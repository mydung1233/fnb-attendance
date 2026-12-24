import base64
import hashlib
import hmac
import socket
import ssl
import struct
from unittest.mock import MagicMock, Mock
from urllib.error import HTTPError, URLError

import pytest
from pg8000 import dbapi
import scramp

from app import setup_enrollment as setup


def test_public_configuration_uses_shared_defaults_and_local_overrides(tmp_path, monkeypatch):
    monkeypatch.setattr(setup, "__file__", str(tmp_path / "ai-service/app/setup_enrollment.py"))
    monkeypatch.delenv("EXPO_PUBLIC_SUPABASE_URL", raising=False)
    monkeypatch.delenv("EXPO_PUBLIC_SUPABASE_KEY", raising=False)
    (tmp_path / ".env").write_text(
        f"EXPO_PUBLIC_SUPABASE_URL={setup.AUTH_ORIGIN}\nEXPO_PUBLIC_SUPABASE_KEY=sb_publishable_fixture\n"
    )
    assert setup.local_public_key() == "sb_publishable_fixture"
    (tmp_path / ".env.local").write_text("EXPO_PUBLIC_SUPABASE_KEY='sb_publishable_override'\n")
    assert setup.local_public_key() == "sb_publishable_override"
    monkeypatch.setenv("EXPO_PUBLIC_SUPABASE_KEY", "sb_publishable_shell")
    assert setup.local_public_key() == "sb_publishable_shell"
    monkeypatch.setenv("EXPO_PUBLIC_SUPABASE_URL", "https://another-project.supabase.co")
    with pytest.raises(RuntimeError, match="project configuration"):
        setup.local_public_key()


def test_ngrok_requires_a_single_https_origin(monkeypatch):
    monkeypatch.setenv("FNB_NGROK_URL", "https://demo.ngrok-free.dev/")
    assert setup.ngrok_origin() == "https://demo.ngrok-free.dev"
    for invalid in ("", "http://demo.ngrok-free.dev", "https://demo.ngrok-free.dev.attacker.test",
                    "https://demo.ngrok-free.dev/path", "https://user@demo.ngrok-free.dev"):
        monkeypatch.setenv("FNB_NGROK_URL", invalid)
        with pytest.raises(setup.EnrollmentCheckFailed):
            setup.ngrok_origin()


def test_demo_keeps_listener_alive_through_public_dns_delay(monkeypatch):
    monkeypatch.setattr(setup.socket, "getaddrinfo", Mock(return_value=[(socket.AF_INET,)]))
    monkeypatch.setenv("ENROLLMENT_SUPABASE_URL", setup.AUTH_ORIGIN)
    monkeypatch.setenv("ENROLLMENT_SUPABASE_PUBLIC_KEY", "sb_publishable_fixture")
    monkeypatch.setenv("FACE_ENROLLMENT_DUPLICATE_THRESHOLD", "0.12")
    monkeypatch.setenv("KEEP_FOR_EXPO_TEST", "preserved")
    server = Mock(started=True, should_exit=False)
    worker = Mock()
    worker.is_alive.return_value = True
    monkeypatch.setattr(setup.threading, "Thread", Mock(return_value=worker))
    monkeypatch.setattr(setup.time, "sleep", Mock())
    origin = "https://demo.trycloudflare.com"
    opener = Mock()
    opener.open.side_effect = [
        HTTPError("", 401, "", {}, None),
        URLError(socket.gaierror("not ready")),
        HTTPError("", 401, "", {}, None),
        URLError(socket.gaierror("DNS interrupted during readiness checks")),
        *[HTTPError("", code, "", {}, None) for code in (
            401, 404, 404, 401, 401, 401, 401, 401, 401, 401, 401,
        )],
    ]
    monkeypatch.setattr(setup, "build_opener", Mock(return_value=opener))

    def launch(command, **kwargs):
        assert not server.should_exit
        assert kwargs["env"]["EXPO_PUBLIC_ENROLLMENT_ORIGIN"] == origin
        assert "FACE_ENROLLMENT_DUPLICATE_THRESHOLD" not in kwargs["env"]
        assert "ENROLLMENT_SUPABASE_URL" not in kwargs["env"]
        assert kwargs["env"]["KEEP_FOR_EXPO_TEST"] == "preserved"
        assert "--clear" in command
        child = Mock()
        child.wait.return_value = 0
        child.poll.return_value = 0
        return child

    monkeypatch.setattr(setup.subprocess, "Popen", launch)
    assert setup.run_demo(server, origin) == 0
    assert [call.args[0].full_url for call in opener.open.call_args_list] == [
        "http://127.0.0.1:8001/enrollment",
        *[origin + path for path in ("/enrollment", "/enrollment", "/enrollment", "/enrollment",
                                     "/health", "/verify", "/face-verification",
                                     "/face-enrollment-review/00000000-0000-0000-0000-000000000000/approve",
                                     "/face-enrollment-review/00000000-0000-0000-0000-000000000000/reject",
                                     "/face-enrollment-review/00000000-0000-0000-0000-000000000000/cleanup",
                                     "/face-enrollment-review/00000000-0000-0000-0000-000000000000/verify-photo",
                                     "/face-enrollment-review/orphan-cleanup",
                                     "/face-liveness/00000000-0000-0000-0000-000000000000/CHECK_IN",
                                     "/attendance-mvp/00000000-0000-0000-0000-000000000000/CHECK_IN")],
    ]
    assert server.should_exit
    worker.join.assert_called_once()


def test_demo_stops_on_unpublished_dns_without_starting_expo(monkeypatch, capsys):
    server = Mock(started=True, should_exit=False)
    worker = Mock()
    worker.is_alive.return_value = True
    monkeypatch.setattr(setup.threading, "Thread", Mock(return_value=worker))
    sleeps = []
    monkeypatch.setattr(setup.time, "sleep", sleeps.append)
    monkeypatch.setattr(setup.time, "monotonic", lambda: sum(sleeps))
    monkeypatch.setattr(setup, "resolve_host", Mock(side_effect=socket.gaierror(11001, "not found")))
    opener = Mock()
    opener.open.side_effect = [HTTPError("", 401, "", {}, None), URLError(socket.gaierror(11001, "not found"))]
    monkeypatch.setattr(setup, "build_opener", Mock(return_value=opener))
    launch = Mock()
    monkeypatch.setattr(setup.subprocess, "Popen", launch)

    assert setup.run_demo(server, "https://demo.trycloudflare.com") == setup.QUICK_TUNNEL_DNS_FAILED
    assert "DNS timeout after 180s" in capsys.readouterr().err
    assert sleeps == [5] * 36
    assert opener.open.call_count == 1
    launch.assert_not_called()
    assert server.should_exit
    worker.join.assert_called_once()


def test_dns_waits_on_same_host_after_legacy_timeout(monkeypatch):
    worker = Mock()
    host = "demo.trycloudflare.com"
    lookup = Mock(side_effect=[socket.gaierror(11001, "not found")] * 35 + [[(socket.AF_INET6,)]])
    monkeypatch.setattr(setup, "resolve_host", lookup)
    sleeps = []
    monkeypatch.setattr(setup.time, "monotonic", lambda: sum(sleeps))
    monkeypatch.setattr(setup.time, "sleep", sleeps.append)
    assert setup.wait_for_public_dns(host, worker)
    assert [call.args for call in lookup.call_args_list] == [(host, n) for n in range(180, 0, -5)]
    assert sleeps == [5] * 35


def test_custom_dns_limit_and_stopped_service(monkeypatch):
    sleeps = []
    monkeypatch.setattr(setup.time, "monotonic", lambda: sum(sleeps))
    monkeypatch.setattr(setup.time, "sleep", sleeps.append)
    monkeypatch.setattr(setup, "resolve_host", Mock(side_effect=socket.gaierror(11001, "not found")))
    worker = Mock()
    assert not setup.wait_for_public_dns("demo.trycloudflare.com", worker, 12)
    assert sleeps == [5, 5, 2]
    worker.is_alive.return_value = False
    with pytest.raises(setup.EnrollmentCheckFailed, match="AI Service stopped"):
        setup.wait_for_public_dns("demo.trycloudflare.com", worker)


@pytest.mark.parametrize("failure, message", [
    (URLError(ssl.SSLError("handshake")), "TLS handshake failed"),
    (HTTPError("", 403, "", {}, None), "expected HTTP 401, got 403"),
])
def test_public_probe_fails_closed_before_expo(monkeypatch, failure, message):
    worker = Mock()
    server = Mock(started=True, should_exit=False)
    monkeypatch.setattr(setup.threading, "Thread", Mock(return_value=worker))
    monkeypatch.setattr(setup, "resolve_host", Mock(return_value=[(socket.AF_INET,)]))
    opener = Mock()
    opener.open.side_effect = [HTTPError("", 401, "", {}, None), failure]
    monkeypatch.setattr(setup, "build_opener", Mock(return_value=opener))
    launch = Mock()
    monkeypatch.setattr(setup.subprocess, "Popen", launch)
    with pytest.raises(setup.EnrollmentCheckFailed, match=message):
        setup.run_demo(server, "https://demo.trycloudflare.com")
    launch.assert_not_called()
    assert server.should_exit


@pytest.mark.parametrize("allow", [True, False])
def test_first_demo_start_stores_only_after_verification_and_consent(monkeypatch, allow):
    actions = Mock()
    monkeypatch.setattr(setup.enrollment_credentials, "read", lambda: None)
    monkeypatch.setattr(setup.enrollment_credentials, "write", actions.save)
    monkeypatch.setattr(setup, "hidden_password", lambda _: "synthetic")
    monkeypatch.setattr(setup, "verify_login", actions.verify)
    monkeypatch.setattr("builtins.input", lambda _: "y" if allow else "")
    assert setup.demo_password(None, "pooler.example") == "synthetic"
    assert [call[0] for call in actions.mock_calls] == (["verify", "save"] if allow else ["verify"])


def test_demo_reuses_saved_password_without_prompting(monkeypatch):
    monkeypatch.setattr(setup.enrollment_credentials, "read", lambda: "synthetic")
    monkeypatch.setattr(setup, "verify_login", Mock())
    prompt = Mock(side_effect=AssertionError("unexpected prompt"))
    monkeypatch.setattr(setup, "hidden_password", prompt)
    monkeypatch.setattr("builtins.input", prompt)
    assert setup.demo_password(None, "pooler.example") == "synthetic"


@pytest.mark.parametrize("replacement_succeeds", [True, False])
def test_demo_replaces_rejected_password_only_after_fresh_login(monkeypatch, replacement_succeeds):
    monkeypatch.setattr(setup.enrollment_credentials, "read", lambda: "stale")
    monkeypatch.setattr(setup, "hidden_password", lambda _: "replacement")
    save = Mock()
    monkeypatch.setattr(setup.enrollment_credentials, "write", save)

    def verify(_tls, password, _host):
        if password == "stale" or not replacement_succeeds:
            with setup.at("dedicated login PostgreSQL connection"):
                raise dbapi.DatabaseError({"C": "28P01", "M": "private server message"})

    monkeypatch.setattr(setup, "verify_login", verify)
    if replacement_succeeds:
        assert setup.demo_password(None, "pooler.example") == "replacement"
        save.assert_called_once_with("replacement")
    else:
        with pytest.raises(setup.SetupFailure):
            setup.demo_password(None, "pooler.example")
        save.assert_not_called()


def test_demo_does_not_prompt_again_for_unrelated_saved_login_failure(monkeypatch):
    monkeypatch.setattr(setup.enrollment_credentials, "read", lambda: "synthetic")
    prompt = Mock(side_effect=AssertionError("unexpected prompt"))
    monkeypatch.setattr(setup, "hidden_password", prompt)

    def fail(*_args):
        with setup.at("dedicated login PostgreSQL connection"):
            raise OSError("network failure")

    monkeypatch.setattr(setup, "verify_login", fail)
    with pytest.raises(setup.SetupFailure):
        setup.demo_password(None, "pooler.example")


def test_quick_tunnel_origin_requires_explicit_demo_mode():
    origin = "https://supervised-test.trycloudflare.com"
    assert setup.enrollment_origin(origin, quick_tunnel_demo=True) == origin
    with pytest.raises(ValueError):
        setup.enrollment_origin(origin)
    for invalid in ("http://supervised-test.trycloudflare.com", origin + "/enrollment", origin + ":444",
                    origin + ".example.com", "https://user@supervised-test.trycloudflare.com"):
        with pytest.raises(ValueError):
            setup.enrollment_origin(invalid, quick_tunnel_demo=True)


def test_pooler_host_comes_from_matching_linked_project(tmp_path):
    config = tmp_path / "pooler-url"
    host = "aws-1-ap-northeast-1.pooler.supabase.com"
    url = f"postgresql://postgres.{setup.PROJECT}@{host}:5432/postgres"
    config.write_text(url, encoding="utf-8")
    assert setup.session_pooler_host(config) == host
    for wrong in (url.replace("5432", "6543"), url.replace(setup.PROJECT, "wrong-project")):
        config.write_text(wrong, encoding="utf-8")
        with pytest.raises(RuntimeError, match="Session Pooler"):
            setup.session_pooler_host(config)


def test_fresh_clone_uses_verified_pooler_without_cli_link_metadata(tmp_path, monkeypatch):
    monkeypatch.setattr(setup, "__file__", str(tmp_path / "ai-service/app/setup_enrollment.py"))
    assert setup.session_pooler_host() == "aws-1-ap-northeast-1.pooler.supabase.com"


def test_pooler_login_uses_project_suffix_but_checks_actual_database_role(monkeypatch):
    connect = MagicMock()
    connection = connect.return_value
    cursor = connection.cursor.return_value
    cursor.fetchone.side_effect = [
        (setup.ROLE, setup.ROLE), (True,) * 16, None,
    ]
    cursor.execute.side_effect = [None] * 4 + [dbapi.DatabaseError({"C": "42501"})]
    monkeypatch.setattr(setup, "connect", connect)
    tls = ssl.create_default_context()
    host = "aws-1-ap-northeast-1.pooler.supabase.com"
    setup.verify_login(tls, "test-password", host)
    connect.assert_called_once_with(f"{setup.ROLE}.{setup.PROJECT}", "test-password", tls, host=host)
    assert all("pg_stat_ssl" not in call.args[0] for call in cursor.execute.call_args_list)
    permission_query = cursor.execute.call_args_list[2].args[0]
    assert "'biometric_private.lock_enrollment_registry()'::regprocedure" in permission_query
    assert "'biometric_private.active_enrollment_templates(uuid)'::regprocedure" in permission_query
    assert "'biometric_private.submit_face_enrollment(uuid,bigint,uuid,real[],text,text,bytea)'::regprocedure" in permission_query
    assert "not has_function_privilege('biometric_private.insert_enrollment" in permission_query
    connection.rollback.assert_called_once()


def test_pooler_validation_rejects_insecure_tls_before_connecting(monkeypatch):
    connect = Mock()
    monkeypatch.setattr(setup, "connect", connect)
    with pytest.raises(setup.EnrollmentCheckFailed, match="certificate and hostname"):
        setup.verify_login(ssl._create_unverified_context(), "test-password", "pooler.example")
    connect.assert_not_called()


@pytest.mark.parametrize(("rows", "expected"), [
    ([("unexpected-user", setup.ROLE)], "current_user or session_user"),
    ([(setup.ROLE, "unexpected-user")], "current_user or session_user"),
    ([(setup.ROLE, setup.ROLE), (False, *([True] * 15))], "missing enrollment_state"),
    ([(setup.ROLE, setup.ROLE), (True, False, *([True] * 14))], "missing lock_enrollment_registry"),
    ([(setup.ROLE, setup.ROLE), (True, True, False, *([True] * 13))], "missing active_enrollment_templates"),
    ([(setup.ROLE, setup.ROLE), (True, True, True, False, *([True] * 12))], "missing submit_face_enrollment"),
    ([(setup.ROLE, setup.ROLE), (True, True, True, True, False, *([True] * 11))], "missing is_face_enrollment_admin"),
    ([(setup.ROLE, setup.ROLE), (True, True, True, True, True, False, *([True] * 10))], "missing face_enrollment_review_template"),
    ([(setup.ROLE, setup.ROLE), (True, True, True, True, True, True, False, *([True] * 9))], "missing face_enrollment_review_photo"),
    ([(setup.ROLE, setup.ROLE), (True, True, True, True, True, True, True, False, *([True] * 8))], "missing approve_face_enrollment"),
    ([(setup.ROLE, setup.ROLE), (True, True, True, True, True, True, True, True, False, *([True] * 7))], "missing reject_face_enrollment"),
    ([(setup.ROLE, setup.ROLE), (True, True, True, True, True, True, True, True, True, False, *([True] * 6))], "missing admin_face_enrollment_cleanup_path"),
    ([(setup.ROLE, setup.ROLE), (True, True, True, True, True, True, True, True, True, True, False, *([True] * 5))], "missing admin_face_enrollment_cleanup_complete"),
    ([(setup.ROLE, setup.ROLE), (True, True, True, True, True, True, True, True, True, True, True, False, *([True] * 4))], "missing admin_face_enrollment_orphan_valid"),
    ([(setup.ROLE, setup.ROLE), (True, True, True, True, True, True, True, True, True, True, True, True, False, *([True] * 3))], "missing admin_face_enrollment_orphan_absent"),
    ([(setup.ROLE, setup.ROLE), (*([True] * 13), False, True, True)], "legacy direct enrollment insert"),
    ([(setup.ROLE, setup.ROLE), (*([True] * 14), False, True)], "unexpected direct table"),
    ([(setup.ROLE, setup.ROLE), (*([True] * 15), False)], "unexpected execute permission"),
])
def test_pooler_validation_reports_safe_specific_reasons(monkeypatch, rows, expected):
    connection = MagicMock()
    connection.cursor.return_value.fetchone.side_effect = rows
    monkeypatch.setattr(setup, "connect", Mock(return_value=connection))
    with pytest.raises(setup.EnrollmentCheckFailed, match=expected) as caught:
        setup.verify_login(ssl.create_default_context(), "test-password", "pooler.example")
    message = setup.diagnostic("dedicated login checks", caught.value)
    assert expected in message and "unexpected-user" not in message


def test_administrator_connection_reaches_scram_with_verified_tls_socket(monkeypatch):
    class ScramStarted(Exception):
        pass

    raw = Mock(spec=socket.socket)
    raw.recv.return_value = b"S"
    encrypted = Mock(spec=ssl.SSLSocket)
    channel = encrypted.makefile.return_value
    challenge = struct.pack("!I", 10) + b"SCRAM-SHA-256-PLUS\0SCRAM-SHA-256\0\0"
    channel.read.side_effect = [struct.pack("!cI", b"R", 4 + len(challenge)), challenge]
    tls = Mock(wrap_socket=Mock(return_value=encrypted))
    start_scram = Mock(side_effect=ScramStarted)
    monkeypatch.setattr(socket, "create_connection", Mock(return_value=raw))
    monkeypatch.setattr(scramp, "ScramClient", start_scram)

    with pytest.raises(ScramStarted):
        setup.connect("postgres", "synthetic-test-password", tls)

    tls.wrap_socket.assert_called_once_with(raw, server_hostname=setup.DB_HOST)
    start_scram.assert_called_once_with(
        ["SCRAM-SHA-256-PLUS", "SCRAM-SHA-256"], "postgres", "synthetic-test-password",
        channel_binding=("tls-server-end-point", encrypted),
    )


def test_verifier_matches_postgresql_scram_format():
    password = "local-test-password-not-a-credential"
    mechanism, setup_data, keys = setup.postgres_scram(password).split("$")
    iterations, salt = setup_data.split(":")
    stored, server = keys.split(":")
    salted = hashlib.pbkdf2_hmac("sha256", password.encode(), base64.b64decode(salt), int(iterations))
    assert mechanism == "SCRAM-SHA-256"
    assert base64.b64decode(stored) == hashlib.sha256(hmac.digest(salted, b"Client Key", "sha256")).digest()
    assert base64.b64decode(server) == hmac.digest(salted, b"Server Key", "sha256")


def test_password_update_only_sends_a_verifier_to_postgres(monkeypatch):
    admin, enrollment = "admin-test-password", "enrollment-test-password"
    mock_connect = MagicMock()
    connection = mock_connect.return_value
    cursor = connection.cursor.return_value
    cursor.fetchone.side_effect = [("postgres", "postgres", True), (True,)]
    monkeypatch.setattr(setup, "connect", mock_connect)
    monkeypatch.setattr(setup, "hidden_password", lambda _: admin)
    tls = object()

    setup.set_password(tls, enrollment)

    mock_connect.assert_called_once_with("postgres", admin, tls)
    statements = [call.args[0] for call in cursor.execute.call_args_list]
    assert statements[-1].startswith("alter role face_enrollment_login password 'SCRAM-SHA-256$")
    assert all(admin not in statement and enrollment not in statement for statement in statements)
    connection.commit.assert_called_once()


def test_authentication_diagnostic_reports_only_class_and_sqlstate():
    error = dbapi.DatabaseError({"C": "28P01", "M": "private URI", "D": "private verifier"})
    assert setup.diagnostic("administrator PostgreSQL connection", error) == (
        "Setup stopped during administrator PostgreSQL authentication (DatabaseError, SQLSTATE 28P01)."
    )


@pytest.mark.parametrize(("code", "stage"), [(62, "hostname"), (20, "certificate")])
def test_tls_diagnostic_distinguishes_hostname_from_certificate(code, stage):
    error = ssl.SSLCertVerificationError("private certificate context")
    error.verify_code = code
    assert setup.diagnostic("TLS handshake", error) == (
        f"Setup stopped during TLS {stage} validation (SSLCertVerificationError, verify code {code})."
    )


def test_alter_role_failure_is_reported_as_update_without_sql(monkeypatch):
    mock_connect = MagicMock()
    connection = mock_connect.return_value
    cursor = connection.cursor.return_value
    cursor.fetchone.side_effect = [("postgres", "postgres", True), (True,)]
    cursor.execute.side_effect = [None, None, dbapi.DatabaseError({"C": "42501", "M": "private SQL"})]
    monkeypatch.setattr(setup, "connect", mock_connect)
    monkeypatch.setattr(setup, "hidden_password", lambda _: "admin-test-password")
    with pytest.raises(setup.SetupFailure, match="enrollment password update") as caught:
        setup.set_password(object(), "enrollment-test-password")
    assert "SQLSTATE 42501" in setup.diagnostic(caught.value.args[0], caught.value.__cause__)
    assert "private SQL" not in setup.diagnostic(caught.value.args[0], caught.value.__cause__)
    connection.commit.assert_not_called()
