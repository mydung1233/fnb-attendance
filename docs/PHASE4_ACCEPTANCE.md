# Phase 4A · Acceptance record

**IMPLEMENTED / MIGRATED / PARTIALLY VERIFIED**

Branch `phase4/attendance`, base `c9b9137`. Existing migrations are unchanged. The owner applied the ninth migration. The owner also executed the negative live suite and submitted the rollback-only probe. This documentation freeze made no remote changes and reran no tests.

## Owner-confirmed development evidence

Project fnb-attendance-dev (bxsnyhzcewnzkpcvumlo), PostgreSQL 17.12 and Supabase CLI 3.4.0. The owner reports migration dry-run and apply PASS, synchronization 9/9, repeated push reported up to date, and additional catalog verification 9/9 PASS. These are owner-confirmed observations and were not rerun by the agent.

| Catalog item | Owner-observed result |
|---|---|
| Attendance tables and tables with RLS | 8 and 8 |
| Session constraints and indexes | 13 and 6. attendance_one_open is unique, valid and partial. |
| anon RPC execution | All four denied. |
| authenticated RPC execution | attendance_read_requests and attendance_read_session_audit only. |
| service_role RPC execution | attendance_submit and attendance_close_overdue only. |
| Session table grants | authenticated SELECT only. No SELECT/INSERT/UPDATE/DELETE/TRUNCATE for anon or service_role. |
| Private schema/evidence | No private USAGE for anon/authenticated and no service_role evidence INSERT. |
| Initial data | One policy version, zero trusted verifiers. Zero sessions, requests, challenges, verification results, provider transactions and session audit rows. |

Positive-path RLS fixtures, PostgreSQL concurrency execution, forced atomic rollback and replay prevention execution remain pending. Real GPS/IP/biometric verification, trusted IPv4 ingress and biometric provider/privacy approval remain pending.

## Previously executed local quality gates

| Check | Result |
|---|---|
| `npm run typecheck` | PASS |
| `npm run lint` | PASS |
| `npm test -- --runInBand` | 115 PASS, 33 SKIPPED, 0 FAIL. 19 passed suites, 6 skipped. 14 Phase 4A source and harness contract checks. |
| `node --check tests/sql/phase4a.concurrency.mjs` and `node --check scripts/run-phase4a-live-test.mjs` | PASS |
| `git diff --check` | PASS |
| PostgreSQL migration execution and domain tests | Pending. No native PostgreSQL tools/service were found. WSL access was denied. After telemetry was disabled, Supabase CLI db lint --local reached the connection step and returned ECONNREFUSED on 127.0.0.1:54322. |
| Phase 4A live opt-in | Owner executed the negative suite. See the live evidence below. Positive-path suite remains NOT RUN. |

Source tests check SQL contracts and preserve the Phase 3 RPC bodies apart from the added guard. They do not validate PostgreSQL parsing, execution, effective remote ACLs or transaction semantics.

## Optional historical local harness (NOT RUN)

The owner will continue with existing Supabase development on PostgreSQL 17.12. The native PostgreSQL 15 harness is preserved and is not a prerequisite for the development negative-path suite.

### Native PostgreSQL 15 on Windows

Use a fresh dedicated native 15.x cluster, bound to IPv4 loopback, with the bundled contrib extension files. Run from the repository root. Have the database owner confirm the exact name and use a local password prompt or PostgreSQL password file outside the repository. Use an OS data directory created for this purpose. No installer was run for this review.

```powershell
# Run only with native PostgreSQL 15 binaries already available.
$bin = 'C:/Program Files/PostgreSQL/15/bin'
$cluster = 'C:/pg-phase4a-disposable/data'
& "$bin/initdb.exe" -D $cluster -U postgres -A scram-sha-256 -W
if ($LASTEXITCODE -ne 0) { throw 'initdb failed' }
& "$bin/pg_ctl.exe" -D $cluster -l 'C:/pg-phase4a-disposable/server.log' -o '-h 127.0.0.1 -p 55432' -w start
if ($LASTEXITCODE -ne 0) { throw 'pg_ctl start failed' }

$env:PATH = "$bin;" + $env:PATH
$env:PGHOST = '127.0.0.1'
$env:PGHOSTADDR = '127.0.0.1'
$env:PGPORT = '55432'
$env:PGUSER = 'postgres'
$env:PGDATABASE = 'phase4a_test_review'
Remove-Item Env:PGSERVICE, Env:PGOPTIONS -ErrorAction SilentlyContinue
$env:PHASE4A_DISPOSABLE = 'YES'
$env:PHASE4A_CONFIRM_DATABASE = $env:PGDATABASE

createdb -h 127.0.0.1 -p 55432 -U postgres phase4a_test_review
if ($LASTEXITCODE -ne 0) { throw 'createdb failed' }
psql -X -v ON_ERROR_STOP=1 -c "comment on database phase4a_test_review is 'Phase 4A disposable native PostgreSQL fixture only'"
if ($LASTEXITCODE -ne 0) { throw 'Database attestation failed' }
$guard = @('-X', '-v', 'ON_ERROR_STOP=1', '-v', 'phase4a_disposable=YES', '-v', "phase4a_database=$env:PHASE4A_CONFIRM_DATABASE")
psql @guard -f tests/sql/phase4a.bootstrap.sql
if ($LASTEXITCODE -ne 0) { throw 'Bootstrap failed' }

$migrations = @(Get-ChildItem supabase/migrations -Filter '*.sql' | Sort-Object Name)
if ($migrations.Count -ne 9) { throw 'Review the migration list before proceeding' }
foreach ($migration in $migrations) {
  psql @guard -f tests/sql/phase4a.target.sql -f $migration.FullName
  if ($LASTEXITCODE -ne 0) { throw "Migration failed: $($migration.Name)" }
}

psql @guard -f tests/sql/phase4a.local.sql
if ($LASTEXITCODE -ne 0) { throw 'Local SQL fixture failed' }
node tests/sql/phase4a.concurrency.mjs
if ($LASTEXITCODE -ne 0) { throw 'Concurrency harness failed' }
```

The guard checks both server and peer addresses, the confirmed database name, current owner, database attestation comment and installed major version. It aborts with a nonzero PostgreSQL error. The fixtures require empty Auth and business data with policy 1 and no trusted verifiers. Loopback addresses cannot establish that a connection is free of SSH tunnels or local proxies. The owner must confirm that the port is bound by the native test PostgreSQL instance from this procedure. Never use these fixtures through a forwarded connection or against Supabase. The SQL fixture rolls back. The concurrency harness commits synthetic fixtures and must run last. Stop the disposable instance after review with `pg_ctl -D $cluster -m fast -w stop`. Database disposal is a separate owner action.

Bootstrap creates the cluster roles `anon`, `authenticated` and `service_role` as NOLOGIN, with BYPASSRLS for service_role. It creates the `auth.users` columns referenced by migrations and a claims-GUC adapter for `auth.uid()`. It grants schema USAGE and function EXECUTE to those roles, leaves Auth table access with the owner, and provides `extensions` for the Phase 3 `btree_gist` extension. Install the migrations as the local owner with sufficient privilege to create roles, extensions, triggers and to SET ROLE. PostgreSQL 15 supplies `gen_random_uuid()` and `sha256(bytea)` from core. This adapter exercises database behavior only. It cannot validate GoTrue token issuance, claims supplied by a gateway, PostgREST route visibility or actual Supabase grants.

## Verification matrix

| Area | Fixture or harness expectation | Execution |
|---|---|---|
| Disposable-target guards | Both reject missing confirmation, non-loopback or ambiguous targets, wrong PostgreSQL version/name/owner/attestation, and nonfresh fixture data. | Source checks and Node syntax checks ran. PostgreSQL guard pending. |
| Vietnam dates and check-in timing | Fixed UTC-to-Vietnam rollover and six-hour overnight template; wall-clock probes at offsets +16/+14, -4/-6 and -59/-61 minutes. | Pending. |
| Deadline and expiry | Closure helper rejects at equality and closes one microsecond later; overdue contention covers valid checkout before and rejection after deadline. Challenge is live when the waiting session blocks, then expires by the DB clock before release. | Pending. |
| Original interleavings | Both orderings for cancel, edit, transfer, employee deactivation, branch deactivation, and overdue closure, plus expiry during lock wait. | 13 cases prepared, pending. |
| Attendance contention | Distinct keys/challenges for two check-ins and two checkouts; duplicate finalization; retry by issuance digest; adjacent schedules competing for one OPEN slot. Assert persisted decisions, consumption, retry equality, single session and exact audit events. | Five added cases prepared, pending. |
| Audit baseline | Two-checkout race starts with actual check-in through the trusted local test path. Overdue race deliberately uses a short synthetic OPEN session with a seeded accepted request and CHECKED_IN audit, then asserts the exact lifecycle array. The local exact-boundary closure probe is an isolated state test. | Pending. |
| Catalog and role behavior | `has_table_privilege` for direct INSERT/UPDATE/DELETE/TRUNCATE, private table and schema grants, both internal RPC grants, and PUBLIC EXECUTE via ACL expansion; simulated role tests for employee self and manager own branchless, transfer and inactivity. | Pending. |
| Data API | Anonymous/internal RPC denial, private schema rejection, own and cross-employee session visibility, manager branch scope, and ADMIN sanitized audit. Manager branchless and inactive/transfer behavior also have local SQL coverage. | Owner negative suite 8/8 PASS. Positive-path assertions NOT RUN. |
| Atomicity | Local SQL fixture forces an audit failure and confirms no session, request finalization or challenge consumption survives. Race checks reject extra states, partial requests and duplicate audit rows. | Pending. |

The concurrency runner waits for `pg_blocking_pids` before allowing the blocker to commit. The runtime check-in and checkout RPCs use `clock_timestamp()`. Exact equality at check-in opening, grace, latest check-in, and checkout acceptance deadline cannot be reliably forced through those RPCs in this harness. Their comparisons are covered by source assertions and the neighboring runtime cases, with exact equality tested only through the existing private closure helper. No clock override was added to the application.

## Opt-in development ACL tests

Use existing approved accounts and inject each exact setting into the local PowerShell process. Never put credentials in chat. Both suites require `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` (load the existing .env.local unchanged), plus the following account settings:

- `PHASE4A_ADMIN_EMAIL`, `PHASE4A_ADMIN_PASSWORD`, `PHASE4A_ADMIN_UID`
- `PHASE4A_MANAGER_EMAIL`, `PHASE4A_MANAGER_PASSWORD`, `PHASE4A_MANAGER_UID`
- `PHASE4A_EMPLOYEE_EMAIL`, `PHASE4A_EMPLOYEE_PASSWORD`, `PHASE4A_EMPLOYEE_UID`

Run the fixture-independent suite from the repository root:

```powershell
$env:PHASE4A_RUN_LIVE = 'YES'
node --env-file=.env.local scripts/run-phase4a-live-test.mjs negative
```

It checks anonymous session/read-RPC denial, write RPC and private schema denial for all four actors, and permitted sanitized reads against a newly generated schedule UUID for each signed-in role. The write RPC calls deliberately pass invalid input that cannot write even if their ACL regresses. An empty response does not establish isolation for existing rows. The runner signs in through normal Auth during preflight and tests, which may create Auth sessions.

The separate `positive` suite additionally requires owner-reviewed values for `PHASE4A_FOREIGN_ATTENDANCE_SCHEDULE_ID`, `PHASE4A_EMPLOYEE_OWN_SCHEDULE_ID`, `PHASE4A_MANAGER_HISTORICAL_SCHEDULE_ID`, `PHASE4A_MANAGER_OUTSIDE_SCHEDULE_ID` and `PHASE4A_MANAGER_BRANCH_ID`. Only after fixture and disposition approval, select that suite using `node --env-file=.env.local scripts/run-phase4a-live-test.mjs positive`. Positive suite is NOT RUN.

### Executed live negative-path evidence

The owner ran the runner in negative mode. Its successful exit confirms that the ADMIN, MANAGER and EMPLOYEE authentication preflights completed according to the runner. The suite reported 8/8 PASS and exit code 0. Owner terminal output:

```text
Phase 4A negative live ACL suite passed (8 tests).
```

The empty-table run establishes the tested API access and denial behavior. Positive row-level visibility still requires approved attendance fixtures.

### Owner rollback-only probe and post-rollback evidence

The owner submitted the [rollback-only probe](../tests/sql/phase4a.fail-closed.rollback.sql) through Supabase SQL Editor. The editor reported success with no rows returned and displayed no SQL error. The final ROLLBACK was preserved. The success NOTICE is absent from the supplied screenshot. Independent confirmation of all internal assertions, review of actual database trigger bodies and verification of external side effects remain pending.

The owner reports **9/9 PASS** for post-rollback checks. Counts were zero for attendance sessions, attendance requests, attendance challenges, trusted verifiers, synthetic test users, synthetic test branches, verification results, session audit records and provider transactions. No residual fixture data was detected within that checked scope. This probe exercised an intended business denial followed by an explicit rollback. Forced-error atomic rollback remains NOT RUN.

## Milestone and remaining acceptance gates

Phase 4A is eligible for a development checkpoint. Full behavioral acceptance and production readiness remain pending. The owner will continue using the existing Supabase development project, without native PostgreSQL, Docker, WSL or staging. The SQL fixture and concurrency harness remain available. Phase 4B design and implementation may proceed separately, with the following requirements mandatory before real attendance activation:

- Independent confirmation of the fail-closed probe assertions and trigger/external-side-effect review.
- Positive-path RLS with actual attendance rows and successful attendance state transitions.
- Concurrent check-in/check-out and controlled lock-wait interleavings.
- Idempotency and replay prevention execution, forced-error atomic rollback, exact time boundaries and complete behavioral regression testing.
- Trusted IPv4 ingress, GPS runtime verification, real face verification and liveness, biometric provider selection and privacy approval.

Real attendance remains disabled. No Phase 4B implementation was performed in this documentation freeze.

## Known limitations carried forward

Phase 3 controlled lock-wait coverage remains limited. Privileged maintenance outside supported RPC/lock paths lies outside the guarantee. Shift-template preview confirmation still lacks an atomic version check. Android runtime remains untested. Expo Doctor was 19/20 due to patch recommendations and was not rerun. Owner-created 3B/3C runtime fixture cleanup remains unverified. The Phase 4B trusted IPv4 ingress and the Phase 4C provider/privacy work are still blockers for real attendance.
## F14-F16 · Live runner review

The launcher forwards only the exact publishable URL/key names, live opt-in, the three fixture account email/password/UID sets, the named fixture identifiers and Windows process basics. It adds the runner marker itself. Database connection variables, access tokens, secret keys and other environment credentials are excluded. Before starting Jest it validates the exact development URL, key contract, fixture settings and file existence. It signs in through the normal publishable Auth path and checks each returned UID and profile role. The tests sign in again in the child process so preflight tokens are never passed to Jest. Both sign-ins can create Supabase Auth sessions. A nonzero exit, missing report, wrong suite, zero tests, or any skipped/todo test fails the launcher. Failures report a bounded stage or role without reproducing Auth responses or raw Jest output.

### Separate DBA plan for positive-path live fixtures

**PENDING.** This plan does not authorize provisioning, live execution or cleanup. Use it only after migration review, explicit development-only approval and a reviewed retention/cleanup procedure. No positive fixture evidence has been recorded.

1. Prepare an owner-approved manifest with literal UUIDs for dedicated synthetic ADMIN, MANAGER and EMPLOYEE accounts, a second synthetic employee for out-of-scope reads, branches inside and outside manager scope, assignments, shifts, schedules, attendance sessions keyed by schedule UUID, and any synthetic request/audit rows. Record the UID and expected role of each Auth account, the owner UID and branch of each schedule/session, expected manager visibility, and the purpose of each branchless request. Require independent DBA verification of every precondition and of the fixture isolation. Keep passwords out of the manifest. A dedicated manager after transfer/inactivation and an inactive employee need a preplanned fixture state or separately approved operation.
2. Review direct, owner-controlled DML as a separate database transaction for synthetic historical rows only. Insert only the allowlisted UUIDs, with valid composite references, timestamps, state, policy attribution and corresponding accepted request and audit rows. No operational schedules, accounts or branches may be changed. Keep history protection enabled during construction. No allowlist entries, provider evidence, mock writer, public RPC or attendance verification bypass are required for a read projection test. Mark the inserted history as synthetic in the fixture manifest. A committed fixture is needed for external Data API sessions to read it, so approve the disposition before any insert.
3. Approve cleanup separately. Recheck project ref, manifest IDs, row ownership, expected counts and references in a single transaction. Preserve evidence and stop if any ID or count differs or any operational row depends on the fixture. The current migration guards historical deletes and provides no live purge routine. Obtain approval for either explicitly retaining the synthetic history on development or a separately reviewed owner-only, exact-ID retention operation. Such an operation must preserve protections outside its transaction and process audit, challenge dependencies and request/session references before deleting parent schedules, assignments and Auth accounts. Broad trigger disabling and ordinary fixture deletion are outside this plan.
4. Keep positive-path live RLS pending until the reviewed manifest and fixture disposition exist. Native disposable PostgreSQL can exercise positive RLS in a rollback fixture without establishing real Supabase Auth/Data API behavior.
