"""Set up the existing development login and run the loopback listener."""

import argparse
import base64
import getpass
import json
import os
import queue
import re
import socket
import ssl
import struct
import subprocess
import sys
import threading
import time
import warnings
from contextlib import contextmanager
from pathlib import Path
from threading import Thread
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener
from urllib.parse import quote, urlsplit

from pg8000 import dbapi
from scramp import ScramMechanism

from . import enrollment_credentials
from .enrollment_config import load_threshold

PROJECT = "bxsnyhzcewnzkpcvumlo"
DB_HOST = f"db.{PROJECT}.supabase.co"
AUTH_ORIGIN = f"https://{PROJECT}.supabase.co"
ROLE = "face_enrollment_login"
POOLER_ROLE = f"{ROLE}.{PROJECT}"
PROJECT_POOLER_HOST = "aws-1-ap-northeast-1.pooler.supabase.com"
DEMO_WEB_ORIGIN = "http://localhost:8081 http://127.0.0.1:8081"
QUICK_TUNNEL_UNREACHABLE = 75
QUICK_TUNNEL_DNS_FAILED = 76


def enrollment_origin(value: str, *, quick_tunnel_demo: bool = False) -> str:
    url = urlsplit(value)
    if (url.scheme != "https" or not url.hostname or url.username is not None or url.password is not None
            or url.port is not None or url.path not in {"", "/"} or url.query or url.fragment):
        raise ValueError("Enrollment requires a bare HTTPS origin")
    is_quick = url.hostname.endswith(".trycloudflare.com")
    if (is_quick != quick_tunnel_demo or
            (is_quick and not re.fullmatch(r"[a-z0-9-]+\.trycloudflare\.com", url.hostname))):
        raise ValueError("Quick Tunnel requires the supervised development option")
    return f"https://{url.hostname}"


def check_processes(worker, connector_pid):
    if not worker.is_alive():
        raise EnrollmentCheckFailed("AI Service stopped during startup")
    if connector_pid is None:
        return
    import _winapi
    try:
        handle = _winapi.OpenProcess(_winapi.SYNCHRONIZE, False, connector_pid)
        try:
            if _winapi.WaitForSingleObject(handle, 0) != _winapi.WAIT_TIMEOUT:
                raise EnrollmentCheckFailed("Tunnel process stopped. Check agent authentication and endpoint availability.")
        finally:
            _winapi.CloseHandle(handle)
    except OSError as error:
        raise EnrollmentCheckFailed(f"Tunnel process unavailable (Windows {error.winerror})") from error


def resolve_host(host: str, remaining: float):
    # getaddrinfo has no timeout on Windows. Bound it without replacing the
    # system resolver used by urllib or changing its cache.
    result = queue.Queue()

    def lookup():
        try:
            result.put(socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM))
        except OSError as error:
            result.put(error)

    Thread(target=lookup, daemon=True).start()
    try:
        records = result.get(timeout=remaining)
    except queue.Empty:
        return None
    if isinstance(records, OSError):
        raise records
    return records


def wait_for_public_dns(host: str, worker, timeout=180, connector_pid=None) -> bool:
    start = time.monotonic()
    deadline = start + timeout
    while True:
        check_processes(worker, connector_pid)
        now = time.monotonic()
        if now >= deadline:
            break
        try:
            records = resolve_host(host, deadline - now)
        except socket.gaierror as error:
            elapsed = time.monotonic() - start
            print(f"DNS +{elapsed:.1f}s/{timeout}s: lookup failed ({error.errno}); "
                  "keeping the same tunnel and AI Service.", flush=True)
            time.sleep(max(0, min(now + 5, deadline) - time.monotonic()))
            continue
        if not records:
            break
        families = sorted({record[0].name for record in records})
        print(f"DNS +{time.monotonic() - start:.1f}s: resolved {','.join(families)}.", flush=True)
        return True
    check_processes(worker, connector_pid)
    print(f"Tunnel DNS timeout after {timeout}s. Expo not started; no hostname rotation.",
          file=sys.stderr, flush=True)
    return False


def run_demo(server, origin: str, dns_timeout=180, connector_pid=None, ngrok=None) -> int:
    class NoRedirect(HTTPRedirectHandler):
        def redirect_request(self, *args, **kwargs):
            return None

    opener = build_opener(NoRedirect())

    def status(base: str, path: str, method: str = "GET") -> int | str:
        try:
            headers = {"ngrok-skip-browser-warning": "true"} if ngrok and base == origin else {}
            with opener.open(Request(base + path, method=method, headers=headers), timeout=3) as response:
                return response.status
        except HTTPError as error:
            error.close()
            return error.code
        except URLError as error:
            if isinstance(error.reason, socket.gaierror):
                return f"DNS lookup failed ({error.reason.errno})"
            if isinstance(error.reason, ssl.SSLCertVerificationError):
                return f"TLS certificate verification failed ({error.reason.verify_code})"
            if isinstance(error.reason, ssl.SSLError):
                return "TLS handshake failed"
            if isinstance(error.reason, TimeoutError):
                return "request timed out"
            return f"transport failed ({type(error.reason).__name__})"
        except TimeoutError:
            return "request timed out"
        except ConnectionError as error:
            return f"transport failed ({type(error).__name__})"

    worker = threading.Thread(target=server.run, daemon=True)
    worker.start()
    expo = None
    agent = None
    try:
        deadline = time.monotonic() + 35
        while worker.is_alive() and time.monotonic() < deadline:
            if server.started:
                break
            time.sleep(0.5)
        else:
            raise EnrollmentCheckFailed("Uvicorn did not start on loopback port 8001")
        local = status("http://127.0.0.1:8001", "/enrollment")
        if local != 401:
            raise EnrollmentCheckFailed(f"loopback GET /enrollment expected HTTP 401, got {local}")
        if ngrok:
            print("Starting ngrok with HTTP inspection disabled.", flush=True)
            agent = subprocess.Popen(
                [ngrok, "http", "http://127.0.0.1:8001", "--url", origin, "--inspect=false"],
                env={k: v for k, v in os.environ.items() if not k.upper().startswith(("ENROLLMENT_", "EXPO_"))},
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL,
            )
            connector_pid = agent.pid
        print("Loopback enrollment verified. Waiting for public tunnel DNS and HTTPS.", flush=True)
        host = urlsplit(origin).hostname
        if not wait_for_public_dns(host, worker, dns_timeout, connector_pid):
            return QUICK_TUNNEL_DNS_FAILED
        checks = (
            ("GET", "/enrollment", 401),
            ("POST", "/enrollment", 401),
            ("GET", "/health", 404),
            ("GET", "/verify", 404),
            ("POST", "/face-verification", 401),
            ("POST", "/face-enrollment-review/00000000-0000-0000-0000-000000000000/approve", 401),
            ("POST", "/face-enrollment-review/00000000-0000-0000-0000-000000000000/reject", 401),
            ("POST", "/face-enrollment-review/00000000-0000-0000-0000-000000000000/cleanup", 401),
            ("POST", "/face-enrollment-review/00000000-0000-0000-0000-000000000000/verify-photo", 401),
            ("POST", "/face-enrollment-review/orphan-cleanup", 401),
            ("POST", "/face-liveness/00000000-0000-0000-0000-000000000000/CHECK_IN", 401),
            ("POST", "/attendance-mvp/00000000-0000-0000-0000-000000000000/CHECK_IN", 401),
        )
        deadline = time.monotonic() + 60
        detail = "public HTTPS returned no response"
        for method, path, expected in checks:
            while worker.is_alive() and time.monotonic() < deadline:
                check_processes(worker, connector_pid)
                actual = status(origin, path, method)
                if isinstance(actual, str) and actual.startswith("DNS lookup failed"):
                    paused = time.monotonic()
                    if not wait_for_public_dns(host, worker, dns_timeout, connector_pid):
                        return QUICK_TUNNEL_DNS_FAILED
                    deadline += time.monotonic() - paused
                if isinstance(actual, str) and actual.startswith("TLS"):
                    raise EnrollmentCheckFailed(actual)
                if actual == expected:
                    if method == "GET" and path == "/enrollment":
                        print("Public GET /enrollment: HTTP 401 (TLS verified).", flush=True)
                    break
                detail = f"public {method} {path} expected HTTP {expected}, got {actual}"
                if isinstance(actual, int) and actual < 500 and actual not in {404, 429}:
                    raise EnrollmentCheckFailed(detail)
                print(f"Retrying {detail}", flush=True)
                time.sleep(2)
            else:
                check_processes(worker, connector_pid)
                print(f"Tunnel HTTPS check failed: {detail}; loopback was ready.", file=sys.stderr, flush=True)
                return QUICK_TUNNEL_UNREACHABLE
        print("Public HTTPS verified: enrollment, face verification, liveness and attendance require authentication.", flush=True)
        expo_env = {
            key: value for key, value in os.environ.items()
            if not key.upper().startswith(("ENROLLMENT_", "NGROK_"))
            and key.upper() != "FACE_ENROLLMENT_DUPLICATE_THRESHOLD"
        }
        expo_env["EXPO_PUBLIC_ENROLLMENT_ORIGIN"] = origin
        expo_env["EXPO_PUBLIC_SUPABASE_URL"] = os.environ["ENROLLMENT_SUPABASE_URL"]
        expo_env["EXPO_PUBLIC_SUPABASE_KEY"] = os.environ["ENROLLMENT_SUPABASE_PUBLIC_KEY"]
        repo = Path(__file__).resolve().parents[2]
        # Own the actual Metro process, not an npm/cmd wrapper that can exit
        # while Metro continues serving a bundle with the old tunnel origin.
        check_processes(worker, connector_pid)
        expo = subprocess.Popen(
            ["node.exe", str(repo / "node_modules/expo/bin/cli"), "start", "--go", "--web", "--port", "8081", "--clear"],
            cwd=repo, env=expo_env,
        )
        if agent is not None:
            while expo.poll() is None:
                check_processes(worker, connector_pid)
                time.sleep(0.5)
        return expo.wait()
    finally:
        try:
            if expo is not None and expo.poll() is None:
                try:
                    # Metro can own subprocesses. Target only this launcher's process tree.
                    subprocess.run(["taskkill.exe", "/PID", str(expo.pid), "/T", "/F"],
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=5)
                finally:
                    if expo.poll() is None:
                        expo.kill()
                    expo.wait(timeout=5)
        finally:
            try:
                if agent is not None and agent.poll() is None:
                    agent.terminate()
                    agent.wait(timeout=5)
            finally:
                server.should_exit = True
                worker.join(timeout=5)


def session_pooler_host(path: Path | None = None) -> str:
    if path is None:
        path = Path(__file__).resolve().parents[2] / "supabase/.temp/pooler-url"
        if not path.exists():
            # A fresh clone has no ignored Supabase CLI link metadata. This is
            # the exact Session Pooler hostname verified from this project's link.
            return PROJECT_POOLER_HOST
    url = urlsplit(path.read_text(encoding="utf-8-sig").strip())
    if (url.scheme not in {"postgres", "postgresql"} or url.username != f"postgres.{PROJECT}"
            or url.port != 5432 or url.path != "/postgres"
            or not re.fullmatch(r"aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com", url.hostname or "")):
        raise RuntimeError("Linked project configuration did not identify its Session Pooler")
    return url.hostname


class SetupFailure(Exception):
    pass


class EnrollmentCheckFailed(Exception):
    """An operator-safe reason from a local enrollment invariant."""


@contextmanager
def at(stage: str):
    try:
        yield
    except SetupFailure:
        raise
    except Exception as error:
        raise SetupFailure(stage) from error


def diagnostic(stage: str, error: BaseException) -> str:
    details = []
    while error is not None:
        if isinstance(error, EnrollmentCheckFailed):
            return f"Setup stopped during {stage}: {error}."
        name = type(error).__name__
        if re.fullmatch(r"[A-Za-z_][A-Za-z_0-9]*", name) and name not in details:
            details.append(name)
        if isinstance(error, ssl.SSLCertVerificationError):
            stage = "TLS hostname validation" if error.verify_code in {62, 64} else "TLS certificate validation"
            details.append(f"verify code {error.verify_code}")
        elif isinstance(error, socket.gaierror):
            stage = "database DNS resolution"
        fields = error.args[0] if error.args and isinstance(error.args[0], dict) else {}
        code = fields.get("C")
        if isinstance(code, str) and re.fullmatch(r"[0-9A-Z]{5}", code):
            details.append(f"SQLSTATE {code}")
            if code.startswith("28") and "connection" in stage:
                stage = stage.replace("connection", "authentication")
        error = error.__cause__ or error.__context__
    return f"Setup stopped during {stage} ({', '.join(details)})."


def probe_connection(tls: ssl.SSLContext, host: str) -> str:
    with at("database DNS resolution"):
        socket.getaddrinfo(host, 5432, family=socket.AF_INET, type=socket.SOCK_STREAM)
    with at("database TCP connection"):
        raw = socket.create_connection((host, 5432), timeout=8)
    with raw:
        with at("PostgreSQL TLS negotiation"):
            raw.sendall(struct.pack("!II", 8, 80877103))  # PostgreSQL SSLRequest
            if raw.recv(1) != b"S":
                raise RuntimeError("Server did not accept TLS negotiation")
        with at("TLS handshake"):
            with tls.wrap_socket(raw, server_hostname=host) as encrypted:
                return encrypted.version()


def hidden_password(prompt: str) -> str:
    # Never fall back to echoed input when PowerShell is redirected.
    if not sys.stdin.isatty() or not sys.stderr.isatty():
        raise RuntimeError("An interactive console is required")
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        return getpass.getpass(prompt)


def postgres_scram(password: str) -> str:
    salt, stored, server, iterations = ScramMechanism("SCRAM-SHA-256").make_auth_info(password)
    salt64, stored64, server64 = (base64.b64encode(value).decode("ascii") for value in (salt, stored, server))
    verifier = f"SCRAM-SHA-256${iterations}:{salt64}${stored64}:{server64}"
    if not re.fullmatch(r"SCRAM-SHA-256\$[0-9]+:[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+", verifier):
        raise RuntimeError("Unexpected SCRAM verifier format")
    return verifier


def connect(user: str, password: str, tls: ssl.SSLContext, *, host: str = DB_HOST):
    return dbapi.connect(host=host, port=5432, database="postgres", user=user,
                         password=password, ssl_context=tls, timeout=8)


def validate_connection(cursor, role: str) -> None:
    cursor.execute("""
        select current_user, session_user,
               coalesce((select ssl from pg_catalog.pg_stat_ssl where pid = pg_backend_pid()), false)
    """)
    if tuple(cursor.fetchone()) != (role, role, True):
        raise RuntimeError("Unexpected database identity or TLS status")


def set_password(tls: ssl.SSLContext, password: str) -> None:
    with at("hidden administrator password entry"):
        admin_password = hidden_password("Supabase postgres password: ")
    with at("local SCRAM verifier generation"):
        verifier = postgres_scram(password)
    with at("administrator PostgreSQL connection"):
        connection = connect("postgres", admin_password, tls)
    with connection:
        del admin_password
        cursor = connection.cursor()
        with at("administrator session identity and TLS verification"):
            validate_connection(cursor, "postgres")
        with at("existing enrollment role and membership validation"):
            cursor.execute("""
            select rolcanlogin and rolinherit
              and not (rolsuper or rolcreaterole or rolcreatedb or rolreplication or rolbypassrls)
              and (
                select count(*) = 1 and bool_and(
                  parent.rolname = 'face_enrollment_executor'
                  and m.inherit_option and not m.set_option and not m.admin_option
                )
                from pg_catalog.pg_auth_members m
                join pg_catalog.pg_roles parent on parent.oid = m.roleid
                where m.member = login_role.oid
              )
            from pg_catalog.pg_roles login_role where rolname = 'face_enrollment_login'
            """)
            row = cursor.fetchone()
            if row is None or row[0] is not True:
                raise RuntimeError("Existing restricted login failed its role check")
        # PostgreSQL accepts a precomputed verifier. This DDL never contains the plaintext password.
        with at("enrollment password update"):
            cursor.execute(f"alter role face_enrollment_login password '{verifier}'")
        with at("enrollment password commit"):
            connection.commit()


def verify_login(tls: ssl.SSLContext, password: str, host: str) -> None:
    if not tls.check_hostname or tls.verify_mode != ssl.CERT_REQUIRED:
        raise EnrollmentCheckFailed("Session Pooler TLS requires certificate and hostname verification")
    with at("dedicated login PostgreSQL connection"):
        connection = connect(POOLER_ROLE, password, tls, host=host)
    with connection:
        cursor = connection.cursor()
        cursor.execute("set transaction read only")
        # pg_stat_ssl describes the pooler's backend leg, not the TLS socket
        # between this process and the pooler. pg8000 requires TLS when passed
        # the verified context above. PostgreSQL still must report our exact role.
        cursor.execute("select current_user, session_user")
        identity = cursor.fetchone()
        if identity is None or tuple(identity) != (ROLE, ROLE):
            raise EnrollmentCheckFailed("current_user or session_user is not the restricted enrollment role")
        cursor.execute("""
            select has_function_privilege('biometric_private.enrollment_state(uuid)', 'EXECUTE'),
              has_function_privilege('biometric_private.lock_enrollment_registry()', 'EXECUTE'),
              has_function_privilege('biometric_private.active_enrollment_templates(uuid)', 'EXECUTE'),
              has_function_privilege('biometric_private.submit_face_enrollment(uuid,bigint,uuid,real[],text,text,bytea)', 'EXECUTE'),
              has_function_privilege('biometric_private.is_face_enrollment_admin(uuid)', 'EXECUTE'),
              has_function_privilege('biometric_private.face_enrollment_review_template(uuid,uuid)', 'EXECUTE'),
              has_function_privilege('biometric_private.face_enrollment_review_photo(uuid,uuid)', 'EXECUTE'),
              has_function_privilege('biometric_private.approve_face_enrollment(uuid,uuid)', 'EXECUTE'),
              has_function_privilege('biometric_private.reject_face_enrollment(uuid,uuid,text)', 'EXECUTE'),
              has_function_privilege('biometric_private.admin_face_enrollment_cleanup_path(uuid,uuid)', 'EXECUTE'),
              has_function_privilege('biometric_private.admin_face_enrollment_cleanup_complete(uuid,uuid)', 'EXECUTE'),
              has_function_privilege('biometric_private.admin_face_enrollment_orphan_valid(text,uuid)', 'EXECUTE'),
              has_function_privilege('biometric_private.admin_face_enrollment_orphan_absent(text,uuid)', 'EXECUTE'),
              not has_function_privilege('biometric_private.insert_enrollment(uuid,bigint,real[],text)', 'EXECUTE'),
              not exists (
                select from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                where n.nspname in ('biometric_private', 'private', 'public') and c.relkind in ('r','p','v','m','f')
                  and (has_table_privilege(c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
                       or has_any_column_privilege(c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))
              ),
              not exists (
                select from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
                where n.nspname in ('biometric_private', 'private', 'public')
                  and p.prorettype not in ('trigger'::regtype,'event_trigger'::regtype)
                  and p.oid not in ('biometric_private.enrollment_state(uuid)'::regprocedure,
                                    'biometric_private.lock_enrollment_registry()'::regprocedure,
                                    'biometric_private.active_enrollment_templates(uuid)'::regprocedure,
                                    'biometric_private.submit_face_enrollment(uuid,bigint,uuid,real[],text,text,bytea)'::regprocedure,
                                    'biometric_private.is_face_enrollment_admin(uuid)'::regprocedure,
                                    'biometric_private.face_enrollment_review_template(uuid,uuid)'::regprocedure,
                                    'biometric_private.face_enrollment_review_photo(uuid,uuid)'::regprocedure,
                                    'biometric_private.approve_face_enrollment(uuid,uuid)'::regprocedure,
                                    'biometric_private.reject_face_enrollment(uuid,uuid,text)'::regprocedure,
                                    'biometric_private.admin_face_enrollment_cleanup_path(uuid,uuid)'::regprocedure,
                                    'biometric_private.admin_face_enrollment_cleanup_complete(uuid,uuid)'::regprocedure,
                                    'biometric_private.admin_face_enrollment_orphan_valid(text,uuid)'::regprocedure,
                                    'biometric_private.admin_face_enrollment_orphan_absent(text,uuid)'::regprocedure)
                  and p.oid is distinct from pg_catalog.to_regprocedure('biometric_private.read_verification_template(uuid)')::oid
                  and p.oid is distinct from pg_catalog.to_regprocedure(
                    'biometric_private.attendance_mvp_begin(uuid,uuid,uuid,text,bytea)')::oid
                  and p.oid is distinct from pg_catalog.to_regprocedure(
                    'biometric_private.attendance_mvp_finish(uuid,uuid,uuid,text,bytea,bigint,text,double precision,double precision,double precision,timestamptz,boolean)')::oid
                  and has_schema_privilege(n.oid, 'USAGE') and has_function_privilege(p.oid, 'EXECUTE')
              )
        """)
        privileges = cursor.fetchone()
        if privileges is None or len(privileges) != 16:
            raise EnrollmentCheckFailed("the enrollment privilege query returned an unexpected result")
        failures = [
            message for allowed, message in zip(privileges, (
                "missing enrollment_state execute permission",
                "missing lock_enrollment_registry execute permission",
                "missing active_enrollment_templates execute permission",
                "missing submit_face_enrollment execute permission",
                "missing is_face_enrollment_admin execute permission",
                "missing face_enrollment_review_template execute permission",
                "missing face_enrollment_review_photo execute permission",
                "missing approve_face_enrollment execute permission",
                "missing reject_face_enrollment execute permission",
                "missing admin_face_enrollment_cleanup_path execute permission",
                "missing admin_face_enrollment_cleanup_complete execute permission",
                "missing admin_face_enrollment_orphan_valid execute permission",
                "missing admin_face_enrollment_orphan_absent execute permission",
                "legacy direct enrollment insert is still executable",
                "unexpected direct table or column permissions",
                "unexpected execute permission on another application function",
            )) if allowed is not True
        ]
        if failures:
            raise EnrollmentCheckFailed("; ".join(failures))
        cursor.execute("select status, revision from biometric_private.enrollment_state(null::uuid)")
        if cursor.fetchone() is not None:
            raise EnrollmentCheckFailed("enrollment_state returned a row for a null user")
        try:
            cursor.execute("select 1 from biometric_private.face_enrollments limit 0")
        except dbapi.DatabaseError as error:
            if not error.args or not isinstance(error.args[0], dict) or error.args[0].get("C") != "42501":
                raise
            connection.rollback()
        else:
            raise EnrollmentCheckFailed("the restricted enrollment role can directly query the template table")


def local_settings(*names: str) -> tuple[str, ...]:
    repo = Path(__file__).resolve().parents[2]
    entries = {}
    for filename in (".env", ".env.local"):
        path = repo / filename
        if path.is_file():
            for line in path.read_text(encoding="utf-8-sig").splitlines():
                name, _, value = line.partition("=")
                if name.strip() in names:
                    entries[name.strip()] = value.strip().strip("'\"")
    return tuple(os.environ.get(name, entries.get(name, "")).strip() for name in names)


def ngrok_origin() -> str:
    value, = local_settings("FNB_NGROK_URL")
    if not re.fullmatch(r"https://[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.ngrok-free\.dev/?", value):
        raise EnrollmentCheckFailed("Set FNB_NGROK_URL to the bare HTTPS ngrok-free.dev origin")
    return enrollment_origin(value)


def local_public_key() -> str:
    origin, key = local_settings("EXPO_PUBLIC_SUPABASE_URL", "EXPO_PUBLIC_SUPABASE_KEY")
    origin = origin.rstrip("/")
    if origin != AUTH_ORIGIN:
        raise RuntimeError("Local project configuration does not match")
    if not key.startswith("sb_publishable_"):
        payload = key.split(".")[1]
        claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        if claims.get("role") != "anon" or claims.get("ref") != PROJECT:
            raise RuntimeError("Expected a project publishable or anon key")
    return key


def demo_password(tls: ssl.SSLContext, host: str) -> str:
    try:
        saved = enrollment_credentials.read()
    except (OSError, UnicodeError):
        print("Could not read the saved enrollment password; enter it locally.", file=sys.stderr)
        saved = None
    if saved is not None:
        try:
            verify_login(tls, saved, host)
            return saved
        except SetupFailure as exc:
            error = exc.__cause__
            fields = error.args[0] if error and error.args and isinstance(error.args[0], dict) else {}
            if exc.args != ("dedicated login PostgreSQL connection",) or not (
                fields.get("C") == "28P01" or
                (fields.get("C") == "XX000" and "password authentication failed" in str(fields.get("M", "")).lower())
            ):
                raise
            print("Saved enrollment password was rejected. Enter the current password.", file=sys.stderr)
    with at("hidden enrollment password entry"):
        password = hidden_password("Enrollment login password: ")
        if not password:
            raise RuntimeError("Password required")
    verify_login(tls, password, host)
    if saved is not None or input("Remember this enrollment password in Windows Credential Manager? [y/N] ").strip().lower() in {"y", "yes"}:
        try:
            enrollment_credentials.write(password)
        except OSError:
            print("Windows Credential Manager could not save the enrollment password.", file=sys.stderr)
    return password


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ca-file", required=True, type=Path, help="Official Supabase project CA PEM file")
    parser.add_argument("--set-password", action="store_true", help="Set the existing role's password before connecting")
    parser.add_argument("--probe", action="store_true", help="Test DNS, TCP and TLS without credentials")
    parser.add_argument("--check-credential", action="store_true",
                        help="Verify the existing enrollment login and optionally remember it, without starting a service")
    parser.add_argument("--origin", help="Approved public HTTPS enrollment origin")
    tunnels = parser.add_mutually_exclusive_group()
    tunnels.add_argument("--ngrok-demo", metavar="NGROK_EXE")
    tunnels.add_argument("--quick-tunnel-demo", action="store_true",
                        help="Allow the supervised, consented development demo and launch Expo")
    parser.add_argument("--dns-timeout", type=int, default=180)
    parser.add_argument("--connector-pid", type=int)
    args = parser.parse_args()
    demo = args.quick_tunnel_demo or bool(args.ngrok_demo)
    if args.ngrok_demo and (args.origin or args.connector_pid):
        parser.error("ngrok uses FNB_NGROK_URL and its own connector")
    if not 1 <= args.dns_timeout <= 86400:
        parser.error("--dns-timeout must be between 1 and 86400 seconds")
    if args.check_credential and (args.probe or args.set_password or demo or args.origin):
        parser.error("--check-credential must be used without startup or password reset options")
    stage = "official CA file lookup"
    password_set = False
    try:
        if not args.probe and not args.check_credential:
            stage = "ai-service/.env FACE_ENROLLMENT_DUPLICATE_THRESHOLD (0 to 2)"
            load_threshold()
        stage = "linked Session Pooler configuration"
        host = session_pooler_host()
        origin = None
        if args.origin or demo:
            stage = "enrollment HTTPS origin"
            origin = ngrok_origin() if args.ngrok_demo else enrollment_origin(
                args.origin or "", quick_tunnel_demo=args.quick_tunnel_demo)
            os.environ["ENROLLMENT_INGRESS_HOST"] = urlsplit(origin).hostname
        if demo:
            if args.set_password:
                raise ValueError("The demonstration uses the existing enrollment password")
            os.environ["ENROLLMENT_WEB_ORIGINS"] = DEMO_WEB_ORIGIN
        stage = "official CA file lookup"
        ca_file = args.ca_file.resolve(strict=True)
        stage = "CA certificate loading"
        tls = ssl.create_default_context(cafile=str(ca_file))
        protocol = probe_connection(tls, host)
        print(f"Session Pooler DNS, TCP, CA and hostname verified ({protocol}).", flush=True)
        if args.probe:
            return 0
        stage = "local project configuration"
        key = local_public_key()
        if args.check_credential:
            stage = "dedicated login TLS, identity and privileges"
            demo_password(tls, host)
            print("Enrollment login and restricted permissions verified.", flush=True)
            return 0
        stage = "loopback port 8001 availability"
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 8001))
        if demo:
            stage = "dedicated login TLS, identity and privileges"
            password = demo_password(tls, host)
        else:
            stage = "hidden enrollment password entry"
            password = hidden_password("Enrollment login password: ")
            if not password:
                raise RuntimeError("Password required")
        if args.set_password:
            if len(password) < 24 or not password.isascii() or not password.isprintable():
                print("Use a randomly generated password of at least 24 printable ASCII characters.", file=sys.stderr)
                return 1
            if password != hidden_password("Confirm enrollment login password: "):
                print("Enrollment passwords did not match.", file=sys.stderr)
                return 1
            stage = "administrator TLS connection or password update"
            set_password(tls, password)
            password_set = True
            print("Enrollment password set. No password or verifier displayed.", flush=True)
        stage = "dedicated login TLS, identity and privileges"
        if not demo:
            verify_login(tls, password, host)
        print("Verified TLS, current_user and session_user, and restricted enrollment access.", flush=True)
        os.environ["ENROLLMENT_DATABASE_URL"] = f"postgresql://{POOLER_ROLE}:{quote(password, safe='')}@{host}:5432/postgres"
        del password
        os.environ["ENROLLMENT_DATABASE_CA_FILE"] = str(ca_file)
        os.environ["ENROLLMENT_SUPABASE_URL"] = AUTH_ORIGIN
        os.environ["ENROLLMENT_SUPABASE_PUBLIC_KEY"] = key
        stage = "loopback listener startup"
        import uvicorn

        config = uvicorn.Config("app.enrollment:app", host="127.0.0.1", port=8001, proxy_headers=False,
                                access_log=False, limit_concurrency=8, workers=1)
        server = uvicorn.Server(config)
        if demo:
            return run_demo(server, origin, args.dns_timeout, args.connector_pid, args.ngrok_demo)
        server.run()
        return 0
    except (Exception, SystemExit) as error:
        # Driver errors can include SQL text. Do not emit diagnostic details here.
        if isinstance(error, SetupFailure):
            stage, error = error.args[0], error.__cause__
        print(diagnostic(stage, error), file=sys.stderr)
        if password_set:
            print("The password was already changed. Retry without --set-password.", file=sys.stderr)
        elif stage == "enrollment password commit":
            print("Commit was not confirmed. Try the intended password without --set-password before repeating the update.",
                  file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        return 130


if __name__ == "__main__":
    raise SystemExit(main())
