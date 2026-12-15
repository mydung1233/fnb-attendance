"""Authenticated biometric enrollment and self-verification loopback service."""

import asyncio
import json
import math
import os
import ssl
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from threading import Lock
from typing import Any
from urllib.parse import unquote, urlsplit
from uuid import UUID

import httpx
from fastapi import FastAPI, HTTPException, Request
from python_multipart.multipart import parse_options_header
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartException
from starlette.middleware.cors import CORSMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.requests import ClientDisconnect

from .attendance_ingress import read_body, signed_request
from .face_service import MAX_IMAGE_BYTES, EnrollmentTemplate, FaceService, VerificationError
from .liveness import ChallengeBook, ChallengeError, FRAME_COUNT, MAX_FRAME_BYTES, TTL_SECONDS
from .main import InMemoryMultipart, bounded_body

CONSENT_VERSION = "face-enrollment-v1"


def deny(status: int, code: str) -> HTTPException:
    return HTTPException(status, detail={"code": code}, headers={"Cache-Control": "no-store"})


def _supabase_request_settings(token: str) -> tuple[str, dict[str, str]]:
    url = os.environ["ENROLLMENT_SUPABASE_URL"].rstrip("/")
    if not url.startswith("https://"):
        raise RuntimeError("HTTPS required")
    headers = {
        "apikey": os.environ["ENROLLMENT_SUPABASE_PUBLIC_KEY"],
        "Authorization": f"Bearer {token}",
    }
    return url, headers


_HTTP_LOCK = Lock()
_HTTP_CLIENT: httpx.Client | None = None
_DB_LOCK = Lock()
_DB_STATE: tuple[tuple[str, str], Any, Any] | None = None


def _http_client() -> httpx.Client:
    global _HTTP_CLIENT
    with _HTTP_LOCK:
        if _HTTP_CLIENT is None or _HTTP_CLIENT.is_closed:
            _HTTP_CLIENT = httpx.Client(timeout=8, follow_redirects=False, trust_env=False)
        return _HTTP_CLIENT


def close_enrollment_clients() -> None:
    global _HTTP_CLIENT, _DB_STATE
    with _HTTP_LOCK:
        client, _HTTP_CLIENT = _HTTP_CLIENT, None
        if client is not None:
            try:
                client.close()
            except Exception:
                pass
    with _DB_LOCK:
        state, _DB_STATE = _DB_STATE, None
        if state is not None:
            _close_raw_connection(state[1])


def _close_raw_connection(raw_conn: Any) -> None:
    try:
        if hasattr(raw_conn, "__exit__"):
            raw_conn.__exit__(None, None, None)
        elif hasattr(raw_conn, "close"):
            raw_conn.close()
    except Exception:
        pass


def authenticate(token: str) -> UUID:
    url, headers = _supabase_request_settings(token)
    response = _http_client().get(f"{url}/auth/v1/user", headers=headers)
    if response.status_code in {400, 401, 403}:
        raise deny(401, "invalid_session")
    response.raise_for_status()
    return UUID(response.json()["id"])


def schedule_allowed(token: str, actor: UUID, schedule: UUID) -> bool:
    url, headers = _supabase_request_settings(token)
    response = _http_client().get(f"{url}/rest/v1/work_schedules", params={
        "select": "id", "id": f"eq.{schedule}", "employee_id": f"eq.{actor}", "status": "eq.SCHEDULED",
    }, headers=headers)
    if response.status_code in {401, 403}:
        raise deny(401, "invalid_session")
    response.raise_for_status()
    return response.json() == [{"id": str(schedule)}]


def bearer(request: Request) -> str:
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token or len(token) > 8192:
        raise deny(401, "invalid_session")
    return token


def _open_db_connection(db_url: str, ca_file: str):
    from pg8000 import dbapi

    url = urlsplit(db_url)
    if (url.scheme not in {"postgres", "postgresql"} or url.query or url.fragment
            or not all((url.hostname, url.username, url.password, url.path.lstrip("/")))):
        raise RuntimeError("Incomplete restricted database settings")
    tls = ssl.create_default_context(cafile=ca_file)
    raw_conn = dbapi.connect(
        host=url.hostname, port=url.port or 5432, user=unquote(url.username),
        password=unquote(url.password), database=unquote(url.path[1:]),
        ssl_context=tls, timeout=8,
    )
    conn = raw_conn.__enter__() if hasattr(raw_conn, "__enter__") else raw_conn
    return raw_conn, conn


def db_call(query: str, args: tuple):
    global _DB_STATE
    db_url = os.environ["ENROLLMENT_DATABASE_URL"]
    ca_file = os.environ["ENROLLMENT_DATABASE_CA_FILE"]
    key = (db_url, ca_file)
    with _DB_LOCK:
        for attempt in range(2):
            reused = _DB_STATE is not None and _DB_STATE[0] == key
            if not reused:
                if _DB_STATE is not None:
                    _close_raw_connection(_DB_STATE[1])
                    _DB_STATE = None
                raw_conn, conn = _open_db_connection(db_url, ca_file)
                _DB_STATE = (key, raw_conn, conn)
            else:
                raw_conn, conn = _DB_STATE[1], _DB_STATE[2]

            stage = "execute"
            try:
                cursor = conn.cursor()
                cursor.execute("set local statement_timeout = '5s'")
                cursor.execute("set local lock_timeout = '3s'")
                cursor.execute(query, args)
                result = cursor.fetchone()
                stage = "commit"
                conn.commit()
                return result
            except Exception:
                _close_raw_connection(raw_conn)
                _DB_STATE = None
                if reused and stage == "execute" and attempt == 0:
                    continue
                raise


def read_state(actor: UUID):
    return db_call("select status, revision from biometric_private.enrollment_state(%s::uuid)", (actor,))


def read_template(actor: UUID) -> EnrollmentTemplate | None:
    row = db_call(
        "select template, model, detector, preprocessing_version from biometric_private.read_verification_template(%s::uuid)",
        (actor,),
    )
    return EnrollmentTemplate(tuple(row[0]), *row[1:]) if row is not None else None


def insert(actor: UUID, revision: int, template):
    row = db_call(
        "select biometric_private.insert_enrollment(%s::uuid, %s::bigint, %s::real[], %s::text)",
        (actor, revision, list(template.embedding), template.detector),
    )
    return row[0]


def begin_attendance(actor, challenge):
    attempt, nonce = challenge.attendance_attempt
    return db_call("select biometric_private.attendance_mvp_begin(%s::uuid, %s::uuid, %s::uuid, %s, %s::bytea)",
                   (actor, attempt, challenge.schedule, challenge.action, nonce))[0]


def _finite_number(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    return float(value)


def finalize_attendance(token, actor, challenge, report):
    sample = report["sample"]
    lat = _finite_number(sample.get("latitude"))
    lon = _finite_number(sample.get("longitude"))
    accuracy = _finite_number(sample.get("accuracy"))
    timestamp = _finite_number(sample.get("timestamp"))
    mocked = sample.get("mocked")
    if (lat is None or lon is None or accuracy is None or timestamp is None
            or not (0 <= timestamp <= 8.64e15) or (mocked is not None and not isinstance(mocked, bool))):
        raise deny(422, "GPS_INVALID_SAMPLE")
    sample_at = datetime.fromtimestamp(timestamp / 1000, timezone.utc)
    attempt, nonce = challenge.attendance_attempt
    return db_call("""select biometric_private.attendance_mvp_finish(
        %s::uuid, %s::uuid, %s::uuid, %s, %s::bytea, %s::bigint, %s,
        %s::double precision, %s::double precision, %s::double precision, %s::timestamptz, %s::boolean)""",
        (actor, attempt, challenge.schedule, challenge.action, nonce, challenge.revision, None,
         lat, lon, accuracy, sample_at, mocked))[0]


async def capture_bytes(request: Request) -> bytes:
    media_type, options = parse_options_header(request.headers.get("content-type", ""))
    if media_type != b"multipart/form-data":
        raise deny(415, "multipart_required")
    if not 1 <= len(options.get(b"boundary", b"")) <= 70:
        raise deny(400, "invalid_multipart")
    try:
        form = await InMemoryMultipart(request.headers, bounded_body(request, MAX_IMAGE_BYTES + 65536),
                                       max_files=1, max_fields=0).parse()
    except MultiPartException:
        raise deny(400, "invalid_multipart") from None
    try:
        upload = form.get("capture")
        if not isinstance(upload, UploadFile):
            raise deny(400, "capture_required")
        if upload.size is None or upload.size > MAX_IMAGE_BYTES:
            raise deny(413, "image_too_large")
        return await upload.read()
    finally:
        await form.close()


async def liveness_frames(request: Request) -> list[bytes]:
    media_type, options = parse_options_header(request.headers.get("content-type", ""))
    if media_type != b"multipart/form-data":
        raise deny(415, "multipart_required")
    if not 1 <= len(options.get(b"boundary", b"")) <= 70:
        raise deny(400, "invalid_multipart")
    try:
        form = await InMemoryMultipart(
            request.headers, bounded_body(request, FRAME_COUNT * MAX_FRAME_BYTES + 65536),
            max_files=FRAME_COUNT, max_fields=0,
        ).parse()
    except MultiPartException:
        raise deny(400, "invalid_multipart") from None
    try:
        entries = form.multi_items()
        if [name for name, _ in entries] != [f"frame{i}" for i in range(FRAME_COUNT)]:
            raise deny(400, "invalid_frames")
        frames = []
        for _, upload in entries:
            if not isinstance(upload, UploadFile) or upload.size is None or not 0 < upload.size <= MAX_FRAME_BYTES:
                raise deny(413, "image_too_large")
            frames.append(await upload.read())
        return frames
    finally:
        await form.close()


def create_enrollment_app(models=None, *, identify=authenticate, state=read_state, persist=insert,
                          template=read_template, eligible_schedule=schedule_allowed, challenges=None,
                          attendance_begin=begin_attendance, attendance_finish=finalize_attendance):
    models = models if models is not None else FaceService()
    challenges = ChallengeBook() if challenges is None else challenges

    @asynccontextmanager
    async def lifespan(_app):
        await run_in_threadpool(models.initialize)
        try:
            yield
        finally:
            close_enrollment_clients()

    api = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None,
                  redirect_slashes=False)
    api.add_middleware(TrustedHostMiddleware, allowed_hosts=[
        "localhost", "127.0.0.1", *os.environ.get("ENROLLMENT_INGRESS_HOST", "").split(),
    ])
    api.add_middleware(CORSMiddleware, allow_origins=os.environ.get("ENROLLMENT_WEB_ORIGINS", "").split(),
                       allow_methods=["GET", "POST"], allow_headers=["Authorization", "Content-Type", "X-Face-Consent"])

    async def actor_state(request):
        token = bearer(request)
        actor = await run_in_threadpool(identify, token)
        current = await run_in_threadpool(state, actor)
        if current is None:
            raise deny(403, "enrollment_forbidden")
        return actor, current

    @api.get("/enrollment")
    async def status(request: Request):
        try:
            _, (current, _) = await actor_state(request)
            return {"status": current}
        except HTTPException:
            raise
        except Exception:
            raise deny(503, "enrollment_unavailable") from None

    @api.post("/enrollment", status_code=201)
    async def enroll(request: Request):
        try:
            actor, (current, revision) = await actor_state(request)
            if request.headers.getlist("X-Face-Consent") != [CONSENT_VERSION]:
                raise deny(422, "consent_required")
            if current == "ACTIVE":
                raise deny(409, "already_enrolled")
            data = await capture_bytes(request)
            prepared = await run_in_threadpool(models.prepare_enrollment, data, consent=True)
            result = await run_in_threadpool(persist, actor, revision, prepared)
            if result == "ACTIVE":
                return {"status": "ACTIVE"}
            if result == "FORBIDDEN":
                raise deny(403, "enrollment_forbidden")
            if result in {"ALREADY_ENROLLED", "ENROLLMENT_CHANGED"}:
                raise deny(409, result.lower())
            raise deny(503, "enrollment_unavailable")
        except HTTPException:
            raise
        except VerificationError as error:
            raise deny(503 if error.code in {"inference_failed", "model_unavailable"} else 422,
                       error.code) from None
        except Exception:
            raise deny(503, "enrollment_unavailable") from None

    @api.post("/face-verification")
    async def verify_face(request: Request):
        try:
            actor, (current, revision) = await actor_state(request)
            if current != "ACTIVE":
                raise deny(409, "not_enrolled")
            if request.headers.getlist("X-Face-Consent") != [CONSENT_VERSION]:
                raise deny(422, "consent_required")
            data = await capture_bytes(request)
            stored = await run_in_threadpool(template, actor)
            if stored is None:
                raise deny(409, "enrollment_changed")
            matched = await run_in_threadpool(models.verify_enrolled, data, stored)
            latest = await run_in_threadpool(state, actor)
            if latest is None or tuple(latest) != ("ACTIVE", revision):
                raise deny(409, "enrollment_changed")
            return {"face_match": matched, "liveness_verified": False}
        except HTTPException:
            raise
        except VerificationError as error:
            raise deny(503 if error.code in {"inference_failed", "model_unavailable"} else 422,
                       error.code) from None
        except Exception:
            raise deny(503, "verification_unavailable") from None

    async def liveness_context(request: Request, schedule: UUID, action: str):
        token = bearer(request)
        actor = await run_in_threadpool(identify, token)
        if action not in {"CHECK_IN", "CHECK_OUT"}:
            raise deny(403, "schedule_unavailable")
        current, allowed = await asyncio.gather(
            run_in_threadpool(state, actor),
            run_in_threadpool(eligible_schedule, token, actor, schedule),
        )
        if current is None:
            raise deny(403, "enrollment_forbidden")
        if not allowed:
            raise deny(403, "schedule_unavailable")
        status_value, revision = current
        if status_value != "ACTIVE":
            raise deny(409, "not_enrolled")
        return actor, revision

    @api.post("/face-liveness/{schedule}/{action}")
    @api.post("/attendance-mvp/{schedule}/{action}")
    async def issue_liveness(request: Request, schedule: UUID, action: str):
        try:
            actor, revision = await liveness_context(request, schedule, action)
            attendance = request.url.path.startswith("/attendance-mvp/")
            challenge = challenges.issue(actor, schedule, action, revision, attendance=attendance)
            if attendance:
                result = await run_in_threadpool(attendance_begin, actor, challenge)
                if result.get("outcome") != "PENDING":
                    raise deny(409, result["reason_code"])
            return {"challenge_id": challenge.id, "poses": challenge.poses, "expires_in_seconds": TTL_SECONDS}
        except ChallengeError as error:
            raise deny(error.status, error.code) from None
        except HTTPException:
            raise
        except Exception:
            raise deny(503, "verification_unavailable") from None

    @api.post("/face-liveness/{schedule}/{action}/{challenge_id}")
    @api.post("/attendance-mvp/{schedule}/{action}/{challenge_id}")
    async def complete_liveness(request: Request, schedule: UUID, action: str, challenge_id: str):
        try:
            actor, revision = await liveness_context(request, schedule, action)
            if request.headers.getlist("X-Face-Consent") != [CONSENT_VERSION]:
                raise deny(422, "consent_required")
            attendance = request.url.path.startswith("/attendance-mvp/")
            challenge = challenges.consume(actor, schedule, action, challenge_id, revision, attendance=attendance)
            frames = await liveness_frames(request)
            challenges.reserve_frames(actor, challenge, frames)
            stored = await run_in_threadpool(template, actor)
            if stored is None:
                raise deny(409, "enrollment_changed")
            await run_in_threadpool(models.verify_liveness, frames, challenge.poses, stored)
            latest = await run_in_threadpool(state, actor)
            if latest is None or tuple(latest) != ("ACTIVE", revision):
                raise deny(409, "enrollment_changed")
            challenges.confirm(actor, challenge)
            return {"face_match": True, "liveness_verified": True}
        except ChallengeError as error:
            raise deny(error.status, error.code) from None
        except HTTPException:
            raise
        except VerificationError as error:
            raise deny(503 if error.code in {"inference_failed", "model_unavailable"} else 422,
                       error.code) from None
        except Exception:
            raise deny(503, "verification_unavailable") from None

    @api.post("/attendance-mvp/{schedule}/{action}/{challenge_id}/submit")
    async def submit_mvp_attendance(request: Request, schedule: UUID, action: str, challenge_id: str):
        try:
            actor, revision = await liveness_context(request, schedule, action)
            challenge = challenges.verified_attendance(actor, schedule, action, challenge_id, revision)
            body = await read_body(request)
            if body is None:
                raise deny(413, "request_too_large")
            report = json.loads(body)
            if not isinstance(report, dict) or not isinstance(report.get("sample"), dict):
                raise deny(400, "invalid_request")
            challenges.confirm_for_submit(actor, challenge)
            result = await run_in_threadpool(attendance_finish, bearer(request), actor, challenge, report)
            if result.get("outcome") != "ACCEPTED":
                raise deny(409, result["reason_code"])
            return {
                "outcome": "ACCEPTED",
                "decided_at": result.get("decided_at"),
                "ipv4_evidence_source": "NOT_REQUIRED",
            }
        except ChallengeError as error:
            raise deny(error.status, error.code) from None
        except (ValueError, TimeoutError, ClientDisconnect):
            raise deny(400, "invalid_request") from None
        except HTTPException:
            raise
        except Exception:
            raise deny(503, "attendance_unavailable") from None

    @api.post("/attendance-finalize")
    async def finalize_attendance_preview(request: Request):
        if len(request.headers.getlist("x-attendance-proof")) != 1:
            raise deny(401, "ingress_signature_required")
        try:
            body = await read_body(request)
        except (TimeoutError, ClientDisconnect):
            raise deny(400, "invalid_request") from None
        if body is None:
            raise deny(413, "request_too_large")
        if not signed_request(request, body):
            raise deny(401, "invalid_ingress_signature")
        try:
            await actor_state(request)
        except HTTPException:
            raise
        except Exception:
            raise deny(503, "attendance_unavailable") from None
        # All requests terminate before writes until database-backed consumption exists.
        raise deny(503, "ingress_preview_verified")

    @api.middleware("http")
    async def prevent_cache(request, call_next):
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    app_origins = os.environ.get("ENROLLMENT_WEB_ORIGINS", "").split()
    if "*" in app_origins or "*" in os.environ.get("ENROLLMENT_INGRESS_HOST", ""):
        raise ValueError("Enrollment requires explicit origins and hosts")
    return api


app = create_enrollment_app()
