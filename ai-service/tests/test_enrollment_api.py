import asyncio
from types import SimpleNamespace
from unittest.mock import MagicMock, Mock
from uuid import UUID

import pytest
from httpx import ASGITransport, AsyncClient

from app.enrollment import CONSENT_VERSION, create_enrollment_app, db_call, deny
from app.face_service import VerificationError

ACTOR = UUID(int=1)


@pytest.fixture
def backend():
    return SimpleNamespace(
        models=Mock(), identify=Mock(return_value=ACTOR),
        state=Mock(return_value=("NOT_ENROLLED", 9)), persist=Mock(return_value="ACTIVE"),
    )


def request(backend, *, method="POST", path="/enrollment", token="verified", consent=CONSENT_VERSION, files=None):
    async def run():
        app = create_enrollment_app(**vars(backend))
        transport = ASGITransport(app=app)
        headers = {"X-Face-Consent": consent}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        async with AsyncClient(transport=transport, base_url="http://127.0.0.1") as client:
            return await client.request(method, path, headers=headers, files=files or {"capture": ("sample.jpg", b"capture")})
    return asyncio.run(run())


def test_persistence_uses_only_verified_actor_and_returns_status(backend):
    response = request(backend)
    assert response.status_code == 201
    assert response.json() == {"status": "ACTIVE"}
    assert response.headers["cache-control"] == "no-store"
    backend.identify.assert_called_once_with("verified")
    backend.models.prepare_enrollment.assert_called_once_with(b"capture", consent=True)
    backend.persist.assert_called_once_with(ACTOR, 9, backend.models.prepare_enrollment.return_value)


@pytest.mark.parametrize("case, expected", [
    ("missing_token", 401), ("invalid_token", 401), ("forbidden", 403),
    ("consent", 422), ("already_active", 409), ("identity_field", 400),
    ("spoof", 422), ("model", 503), ("database", 503), ("write_collision", 409),
    ("revoked_during_inference", 409), ("role_changed_during_inference", 403),
])
def test_enrollment_denials_are_privacy_safe(backend, case, expected):
    options = {}
    if case == "missing_token":
        options["token"] = ""
    elif case == "invalid_token":
        backend.identify.side_effect = deny(401, "invalid_session")
    elif case == "forbidden":
        backend.state.return_value = None
    elif case == "consent":
        options["consent"] = "old"
    elif case == "already_active":
        backend.state.return_value = ("ACTIVE", 9)
    elif case == "identity_field":
        options["files"] = {"capture": ("sample.jpg", b"capture"), "actor": (None, "other")}
    elif case == "spoof":
        backend.models.prepare_enrollment.side_effect = VerificationError("spoof_detected", "capture")
    elif case == "model":
        backend.models.prepare_enrollment.side_effect = VerificationError("inference_failed", "capture")
    elif case == "database":
        backend.persist.side_effect = RuntimeError("sensitive database failure")
    else:
        backend.persist.return_value = {
            "write_collision": "ALREADY_ENROLLED", "revoked_during_inference": "ENROLLMENT_CHANGED",
            "role_changed_during_inference": "FORBIDDEN",
        }[case]
    response = request(backend, **options)
    assert response.status_code == expected
    assert set(response.json()) == {"detail"} and set(response.json()["detail"]) == {"code"}
    assert "sensitive" not in response.text
    if case not in {"database", "write_collision", "revoked_during_inference", "role_changed_during_inference"}:
        backend.persist.assert_not_called()


@pytest.mark.parametrize("path", ["/verify", "/health", "/docs", "/openapi.json"])
def test_enrollment_listener_excludes_local_diagnostics(backend, path):
    assert request(backend, method="GET", path=path).status_code == 404


def test_status_returns_no_revision_or_template(backend):
    response = request(backend, method="GET")
    assert response.json() == {"status": "NOT_ENROLLED"}
    backend.persist.assert_not_called()


@pytest.mark.parametrize("matched", [True, False])
def test_face_verification_reads_only_authenticated_template_and_returns_no_biometrics(backend, matched):
    backend.state.return_value = ["ACTIVE", 9]
    backend.template = Mock(return_value=object())
    backend.models.verify_enrolled.return_value = matched
    response = request(backend, path="/face-verification")
    assert response.status_code == 200
    assert response.json() == {"face_match": matched, "liveness_verified": False}
    backend.template.assert_called_once_with(ACTOR)
    backend.models.verify_enrolled.assert_called_once_with(b"capture", backend.template.return_value)
    backend.persist.assert_not_called()


@pytest.mark.parametrize(("case", "status", "code"), [
    ("anonymous", 401, "invalid_session"),
    ("forbidden", 403, "enrollment_forbidden"),
    ("no_template", 409, "not_enrolled"),
    ("spoof", 422, "spoof_detected"),
    ("multiple", 422, "multiple_faces"),
    ("revoked", 409, "enrollment_changed"),
    ("bad_body", 400, "invalid_multipart"),
])
def test_face_verification_denials(backend, case, status, code):
    backend.state.return_value = ("ACTIVE", 9)
    backend.template = Mock(return_value=object())
    options = {}
    if case == "anonymous":
        options["token"] = ""
    elif case == "forbidden":
        backend.state.return_value = None
    elif case == "no_template":
        backend.state.return_value = ("NOT_ENROLLED", 9)
    elif case == "spoof":
        backend.models.verify_enrolled.side_effect = VerificationError("spoof_detected")
    elif case == "multiple":
        backend.models.verify_enrolled.side_effect = VerificationError("multiple_faces")
    elif case == "revoked":
        backend.state.side_effect = [("ACTIVE", 9), ("NOT_ENROLLED", 10)]
    elif case == "bad_body":
        options["files"] = {"capture": ("sample.jpg", b"capture"), "actor": (None, "other")}
    response = request(backend, path="/face-verification", **options)
    assert response.status_code == status
    assert response.json() == {"detail": {"code": code}}
    if case in {"anonymous", "forbidden", "no_template", "bad_body"}:
        backend.template.assert_not_called()
    backend.persist.assert_not_called()


def test_db_requires_verified_tls_and_confirms_commit(monkeypatch):
    import ssl

    from pg8000 import dbapi

    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    create_context = Mock(return_value=context)
    monkeypatch.setattr(ssl, "create_default_context", create_context)
    monkeypatch.setenv("ENROLLMENT_DATABASE_CA_FILE", "test-ca.pem")
    monkeypatch.setenv("ENROLLMENT_DATABASE_URL", "postgresql://test:local%40only@db.example.test:6543/db")
    connect = MagicMock()
    monkeypatch.setattr(dbapi, "connect", connect)
    conn = connect.return_value.__enter__.return_value
    conn.cursor.return_value.fetchone.return_value = ["ACTIVE"]
    query = "select biometric_private.enrollment_state(%s::uuid)"
    assert db_call(query, (ACTOR,)) == ["ACTIVE"]
    create_context.assert_called_once_with(cafile="test-ca.pem")
    assert context.check_hostname and context.verify_mode == ssl.CERT_REQUIRED
    assert connect.call_args.kwargs["ssl_context"] is context
    assert connect.call_args.kwargs["host"] == "db.example.test"
    conn.cursor.return_value.execute.assert_called_with(query, (ACTOR,))
    conn.commit.assert_called_once()
    conn.commit.side_effect = RuntimeError("commit failed")
    with pytest.raises(RuntimeError, match="commit failed"):
        db_call(query, (ACTOR,))
