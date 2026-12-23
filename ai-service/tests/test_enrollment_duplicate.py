from concurrent.futures import ThreadPoolExecutor
import hashlib
from pathlib import Path
from threading import Lock
from unittest.mock import Mock
from uuid import UUID

import pytest

from app.enrollment import (
    _duplicate_threshold, _storage_request, _verify_review_photo_bytes,
    check_and_approve, check_and_submit,
)
from app.face_service import FACENET, PREPROCESSING_VERSION, EnrollmentTemplate, VerificationError

ACTOR_A = UUID(int=1)
ACTOR_B = UUID(int=2)
ADMIN = UUID(int=3)
REQUEST_A = UUID(int=101)
BRANCH_A = UUID(int=10)
BRANCH_B = UUID(int=20)
FACE = tuple([1.0, *([0.0] * 511)])
PHOTO = b"\xff\xd8\xffapproved-capture"


def template(embedding=FACE):
    return EnrollmentTemplate(embedding, FACENET, "yunet", PREPROCESSING_VERSION)


class SharedRegistry:
    def __init__(self):
        self.lock = Lock()
        self.rows = {}
        self.requests = {}
        self.inserts = []
        self.approvals = []
        self.thresholds = []
        self.photo_hashes = []


class RegistryConnection:
    def __init__(self, registry):
        self.registry = registry
        self.pending = None
        self.pending_approval = None
        self.locked = False
        self.cursor_instance = RegistryCursor(self)

    def cursor(self):
        return self.cursor_instance

    def commit(self):
        if self.pending:
            actor, row = self.pending
            self.registry.rows[actor] = row
            self.registry.inserts.append(actor)
        if self.pending_approval:
            request_id, actor, record = self.pending_approval
            self.registry.rows[actor] = record
            self.registry.requests[request_id]["status"] = "APPROVED"
            self.registry.approvals.append(request_id)
        if self.locked:
            self.locked = False
            self.registry.lock.release()

    def rollback(self):
        self.pending = None
        self.pending_approval = None
        if self.locked:
            self.locked = False
            self.registry.lock.release()

    def close(self):
        pass


class RegistryCursor:
    def __init__(self, connection):
        self.connection = connection
        self.rows = []
        self.row = None

    def execute(self, query, args=()):
        registry = self.connection.registry
        if "lock_enrollment_registry" in query:
            registry.lock.acquire()
            self.connection.locked = True
        elif "active_enrollment_templates" in query:
            actor = args[0]
            records = [
                (record["template"].embedding, FACENET, "yunet", PREPROCESSING_VERSION)
                for owner, record in registry.rows.items()
                if owner != actor and (record["active"] or record.get("pending"))
            ]
            records.extend(
                (record["template"].embedding, FACENET, "yunet", PREPROCESSING_VERSION)
                for record in registry.requests.values()
                if record["actor"] != actor and record["status"] == "PENDING"
            )
            self.rows = records
        elif "face_enrollment_review_template" in query:
            request_id, _reviewer = args
            request = registry.requests.get(request_id)
            self.row = None if request is None or request["status"] != "PENDING" else (
                request["actor"], request["template"].embedding, FACENET, "yunet", PREPROCESSING_VERSION,
            )
        elif "face_enrollment_review_photo" in query:
            request_id, _reviewer = args
            request = registry.requests.get(request_id)
            self.row = None if request is None or request["status"] != "PENDING" else (
                request["photo_path"], request["photo_sha256"],
            )
        elif "submit_face_enrollment" in query:
            actor, _revision, request_id, embedding, detector, photo_path, photo_sha256 = args
            registry.photo_hashes.append((photo_path, photo_sha256))
            if actor in registry.rows and registry.rows[actor]["active"]:
                self.row = ("ALREADY_ENROLLED",)
            elif actor in registry.rows and registry.rows[actor].get("pending"):
                self.row = ("PENDING_REQUEST_EXISTS",)
            else:
                self.connection.pending = (actor, {
                    "template": template(tuple(embedding)),
                    "branch": BRANCH_A if actor == ACTOR_A else BRANCH_B,
                    "active": False, "pending": True,
                })
                registry.requests[request_id] = {
                    "actor": actor, "template": template(tuple(embedding)),
                    "branch": BRANCH_A if actor == ACTOR_A else BRANCH_B,
                    "status": "PENDING", "photo_path": photo_path, "photo_sha256": photo_sha256,
                }
                self.row = ("PENDING",)
        elif "approve_face_enrollment" in query:
            request_id, _reviewer = args
            request = registry.requests.get(request_id)
            if request is None or request["status"] != "PENDING":
                self.row = ("NOT_PENDING",)
            elif request["actor"] in registry.rows and registry.rows[request["actor"]]["active"]:
                self.row = ("ALREADY_ENROLLED",)
            else:
                self.connection.pending_approval = (request_id, request["actor"], {
                    "template": request["template"], "branch": request["branch"],
                    "active": True, "pending": False,
                })
                self.row = ("APPROVED",)
        else:
            self.row = (None,)

    def fetchone(self):
        return self.row

    def fetchall(self):
        return self.rows


class FakeModels:
    def __init__(self, *, failure=None):
        self.failure = failure

    def has_duplicate_enrollment(self, candidate, enrolled, threshold):
        if self.failure:
            raise self.failure
        return any(candidate.embedding == item.embedding for item in enrolled)


def use_registry(monkeypatch, registry):
    monkeypatch.setenv("FACE_ENROLLMENT_DUPLICATE_THRESHOLD", "0.17")
    monkeypatch.setenv("ENROLLMENT_DATABASE_URL", "postgresql://test:secret@db.example.test/db")
    monkeypatch.setenv("ENROLLMENT_DATABASE_CA_FILE", "test-ca.pem")
    monkeypatch.setattr(
        "app.enrollment._open_db_connection",
        lambda *_args: (lambda conn: (conn, conn))(RegistryConnection(registry)),
    )
    monkeypatch.setattr("app.enrollment._storage_request", lambda *_args, **_kwargs: None)
    monkeypatch.setattr("app.enrollment._verify_review_photo_bytes", lambda *_args: None)


def add_pending(registry, *, request_id=REQUEST_A, actor=ACTOR_A, embedding=FACE):
    registry.requests[request_id] = {
        "actor": actor, "template": template(embedding), "branch": BRANCH_A, "status": "PENDING",
        "photo_path": f"{actor}/{request_id}.jpg", "photo_sha256": hashlib.sha256(PHOTO).digest(),
    }


def test_duplicate_in_another_branch_is_rejected_without_exposing_identity(monkeypatch):
    registry = SharedRegistry()
    registry.rows[ACTOR_A] = {"template": template(), "branch": BRANCH_A, "active": True}
    use_registry(monkeypatch, registry)

    result = check_and_submit(ACTOR_B, 4, template(), FakeModels(), "token", PHOTO)

    assert result == "DUPLICATE_FACE"
    assert registry.inserts == []


def test_nonmatching_face_is_saved_and_uses_configured_threshold(monkeypatch):
    registry = SharedRegistry()
    registry.rows[ACTOR_A] = {"template": template(), "branch": BRANCH_A, "active": True}
    use_registry(monkeypatch, registry)
    models = Mock()
    models.has_duplicate_enrollment.return_value = False

    assert check_and_submit(ACTOR_B, 4, template(tuple([0.0, 1.0, *([0.0] * 510)])),
                            models, "token", PHOTO) == "PENDING"
    models.has_duplicate_enrollment.assert_called_once_with(
        template(tuple([0.0, 1.0, *([0.0] * 510)])),
        [template()],
        0.17,
    )
    assert registry.inserts == [ACTOR_B]
    path, digest = registry.photo_hashes[0]
    assert path.startswith(f"{ACTOR_B}/")
    assert digest == hashlib.sha256(PHOTO).digest()


def test_same_account_is_excluded_and_existing_enrollment_remains_blocked(monkeypatch):
    registry = SharedRegistry()
    registry.rows[ACTOR_A] = {"template": template(), "branch": BRANCH_A, "active": True}
    use_registry(monkeypatch, registry)
    models = FakeModels()

    assert check_and_submit(ACTOR_A, 4, template(), models, "token", PHOTO) == "ALREADY_ENROLLED"
    assert registry.inserts == []


def test_reenrollment_after_reset_is_allowed_when_no_other_active_template_matches(monkeypatch):
    registry = SharedRegistry()
    registry.rows[ACTOR_A] = {"template": template(), "branch": BRANCH_A, "active": False}
    use_registry(monkeypatch, registry)

    assert check_and_submit(ACTOR_A, 5, template(), FakeModels(), "token", PHOTO) == "PENDING"
    assert registry.inserts == [ACTOR_A]


def test_reenrollment_after_rejection_is_allowed(monkeypatch):
    registry = SharedRegistry()
    add_pending(registry)
    registry.requests[REQUEST_A]["status"] = "REJECTED"
    use_registry(monkeypatch, registry)

    assert check_and_submit(ACTOR_A, 5, template(), FakeModels(), "token", PHOTO) == "PENDING"
    assert registry.inserts == [ACTOR_A]


def test_concurrent_enrollments_of_same_face_are_serialized(monkeypatch):
    registry = SharedRegistry()
    use_registry(monkeypatch, registry)
    models = FakeModels()

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(
            lambda actor: check_and_submit(actor, 4, template(), models, "token", PHOTO),
            [ACTOR_A, ACTOR_B],
        ))

    assert sorted(results) == ["DUPLICATE_FACE", "PENDING"]
    assert len(registry.inserts) == 1


def test_comparison_failure_rolls_back_without_saving(monkeypatch):
    registry = SharedRegistry()
    use_registry(monkeypatch, registry)

    with pytest.raises(VerificationError, match="inference_failed"):
        check_and_submit(ACTOR_A, 4, template(), FakeModels(failure=VerificationError("inference_failed")), "token", PHOTO)

    assert registry.inserts == []
    assert registry.rows == {}


def test_private_photo_storage_failure_does_not_save_template(monkeypatch):
    registry = SharedRegistry()
    use_registry(monkeypatch, registry)
    monkeypatch.setattr("app.enrollment._storage_request",
                        Mock(side_effect=RuntimeError("private storage unavailable")))

    with pytest.raises(RuntimeError, match="private storage unavailable"):
        check_and_submit(ACTOR_A, 4, template(), FakeModels(), "token", PHOTO)

    assert registry.inserts == []
    assert registry.rows == {}


def test_storage_delete_uses_prefix_api_and_review_hash_checks_uploaded_bytes(monkeypatch):
    import app.enrollment as enrollment

    path = f"{ACTOR_A}/{REQUEST_A}.jpg"
    response = Mock(status_code=200, content=PHOTO)
    response.raise_for_status = Mock()
    client = Mock()
    client.request.return_value = response
    client.get.return_value = response
    monkeypatch.setattr(enrollment, "_supabase_request_settings", lambda _token: (
        "https://supabase.example.test", {"Authorization": "Bearer admin"},
    ))
    monkeypatch.setattr(enrollment, "_http_client", lambda: client)

    _storage_request("DELETE", "admin", path)
    client.request.assert_called_once_with(
        "DELETE",
        "https://supabase.example.test/storage/v1/object/face-enrollment-pending",
        headers={"Authorization": "Bearer admin"},
        json={"prefixes": [path]},
    )
    _verify_review_photo_bytes("admin", path, hashlib.sha256(PHOTO).digest())
    client.get.assert_called_once()

    client.get.return_value = Mock(status_code=200, content=b"different capture")
    client.get.return_value.raise_for_status = Mock()
    with pytest.raises(VerificationError, match="review_photo_integrity_failed"):
        _verify_review_photo_bytes("admin", path, hashlib.sha256(PHOTO).digest())


def test_ai_duplicate_rejection_does_not_upload_the_capture(monkeypatch):
    registry = SharedRegistry()
    registry.rows[ACTOR_A] = {"template": template(), "branch": BRANCH_A, "active": True}
    use_registry(monkeypatch, registry)
    storage = Mock()
    monkeypatch.setattr("app.enrollment._storage_request", storage)

    assert check_and_submit(ACTOR_B, 4, template(), FakeModels(), "token", PHOTO) == "DUPLICATE_FACE"
    storage.assert_not_called()
    assert registry.photo_hashes == []


def test_approval_rechecks_other_pending_templates_then_activates_only_on_success(monkeypatch):
    registry = SharedRegistry()
    add_pending(registry)
    use_registry(monkeypatch, registry)

    assert check_and_approve(REQUEST_A, ADMIN, FakeModels(), "admin-token") == "APPROVED"
    assert registry.requests[REQUEST_A]["status"] == "APPROVED"
    assert registry.rows[ACTOR_A]["active"] is True
    assert registry.approvals == [REQUEST_A]


def test_approval_refuses_photo_that_differs_from_the_enrollment_capture(monkeypatch):
    registry = SharedRegistry()
    add_pending(registry)
    use_registry(monkeypatch, registry)
    monkeypatch.setattr(
        "app.enrollment._verify_review_photo_bytes",
        Mock(side_effect=VerificationError("review_photo_integrity_failed")),
    )

    with pytest.raises(VerificationError, match="review_photo_integrity_failed"):
        check_and_approve(REQUEST_A, ADMIN, FakeModels(), "admin-token")

    assert registry.requests[REQUEST_A]["status"] == "PENDING"
    assert registry.approvals == []


def test_approval_duplicate_and_ai_failure_leave_template_pending(monkeypatch):
    registry = SharedRegistry()
    add_pending(registry)
    registry.rows[ACTOR_B] = {"template": template(), "branch": BRANCH_B, "active": True}
    use_registry(monkeypatch, registry)

    assert check_and_approve(REQUEST_A, ADMIN, FakeModels(), "admin-token") == "DUPLICATE_FACE"
    assert registry.requests[REQUEST_A]["status"] == "PENDING"
    assert ACTOR_A not in registry.rows

    with pytest.raises(VerificationError, match="inference_failed"):
        check_and_approve(REQUEST_A, ADMIN, FakeModels(failure=VerificationError("inference_failed")), "admin-token")
    assert registry.requests[REQUEST_A]["status"] == "PENDING"
    assert ACTOR_A not in registry.rows


def test_global_lock_serializes_approval_with_new_enrollment(monkeypatch):
    registry = SharedRegistry()
    add_pending(registry)
    use_registry(monkeypatch, registry)

    def submit():
        return check_and_submit(ACTOR_B, 4, template(), FakeModels(), "token", PHOTO)

    with ThreadPoolExecutor(max_workers=2) as pool:
        approval = pool.submit(check_and_approve, REQUEST_A, ADMIN, FakeModels(), "admin-token")
        submission = pool.submit(submit)
        results = [approval.result(), submission.result()]

    assert "APPROVED" in results
    assert "DUPLICATE_FACE" in results
    assert registry.rows[ACTOR_A]["active"] is True
    assert ACTOR_B not in registry.rows


def test_missing_duplicate_threshold_fails_closed():
    with pytest.MonkeyPatch.context() as monkeypatch:
        monkeypatch.delenv("FACE_ENROLLMENT_DUPLICATE_THRESHOLD", raising=False)
        with pytest.raises(VerificationError, match="duplicate_check_unavailable"):
            _duplicate_threshold()


def test_database_guard_reads_all_branches_and_serializes_with_transaction():
    migration = (Path(__file__).resolve().parents[2] / "supabase" / "migrations" /
                 "202612220006_face_enrollment_duplicate_guard.sql").read_text(encoding="utf-8")
    templates_function = migration.split("create function biometric_private.active_enrollment_templates", 1)[1]
    templates_function = templates_function.split("$$;", 1)[0]
    lock_function = migration.split("create function biometric_private.lock_enrollment_registry", 1)[1]
    lock_function = lock_function.split("$$;", 1)[0]

    assert "employee.is_active" in templates_function
    assert "profile.role in ('EMPLOYEE', 'MANAGER')" in templates_function
    assert "branch" not in templates_function.lower()
    assert "pg_advisory_xact_lock" in lock_function


def test_review_migration_keeps_pending_and_approved_templates_private_and_serialized():
    migration = (Path(__file__).resolve().parents[2] / "supabase" / "migrations" /
                 "202612220007_face_enrollment_admin_review.sql").read_text(encoding="utf-8")
    templates_function = migration.split("create or replace function biometric_private.active_enrollment_templates", 1)[1]
    templates_function = templates_function.split("$$;", 1)[0]
    approval_function = migration.split("create function biometric_private.approve_face_enrollment", 1)[1]
    approval_function = approval_function.split("$$;", 1)[0]

    assert "union all" in templates_function.lower()
    assert "request.status = 'PENDING'" in templates_function
    assert "biometric_private.face_enrollments" in templates_function
    assert "pg_advisory_xact_lock" in approval_function
    assert "role = 'ADMIN'" in approval_function
    assert "insert into biometric_private.face_enrollments" in approval_function
    assert "status = 'APPROVED'" in approval_function
    assert "public, anon, authenticated, service_role, face_enrollment_executor" in migration
    assert "values ('face-enrollment-pending', 'face-enrollment-pending', false" in migration
    assert "create policy face_enrollment_photo_admin_read" in migration
    assert "create policy face_enrollment_photo_upload" in migration
    assert "create trigger face_enrollment_decision_notification" in migration


def test_review_migration_binds_images_and_requires_confirmed_storage_cleanup():
    migration = (Path(__file__).resolve().parents[2] / "supabase" / "migrations" /
                 "202612220007_face_enrollment_admin_review.sql").read_text(encoding="utf-8").lower()
    rejected_check = migration.split("status = 'rejected'", 1)[1].split("),", 1)[0]
    cleanup_function = migration.split(
        "create function biometric_private.admin_face_enrollment_cleanup_complete", 1,
    )[1].split("$$;", 1)[0]
    read_policy_function = migration.split("create function public.can_read_face_enrollment_photo", 1)[1].split(
        "$$;", 1,
    )[0]
    delete_policy = migration.split("create policy face_enrollment_photo_delete", 1)[1].split(";", 1)[0]
    reset_function = migration.split("create or replace function public.delete_my_face_enrollment", 1)[1].split(
        "$$;", 1,
    )[0]

    assert "rejection_reason is not null" in rejected_check
    assert "photo_sha256 bytea" in migration
    assert "pg_catalog.octet_length(p_photo_sha256) <> 32" in migration
    assert "p.role = 'admin'" in read_policy_function
    assert "public.can_delete_face_enrollment_photo(name)" in delete_policy
    assert "public.can_delete_stale_face_enrollment_orphan(name)" in delete_policy
    assert "photo_path = p_path" in migration
    assert "r.status = 'pending'" in migration
    assert "r.status in ('approved', 'rejected')" in migration
    assert "object.created_at < pg_catalog.clock_timestamp() - interval '1 hour'" in migration
    assert "object.name = v_path" in cleanup_function
    assert cleanup_function.index("object_still_exists") < cleanup_function.index("set photo_path = null")
    assert "request.status = 'pending'" in reset_function
    assert "enrollment_review_pending" in reset_function
