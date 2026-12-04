# Phase 4A · Acceptance record

**IMPLEMENTED / MIGRATED / PARTIALLY VERIFIED**

## Phase 4B.2 local verification and future diagnostic procedure

**IMPLEMENTED / LOCALLY VERIFIED.** Device GPS runtime verification remains pending.

**PUBLIC_IPV4_TRUST_NOT_ESTABLISHED. Real attendance remains disabled.** Local unit tests cover client acquisition/domain behavior and the request handler with mocked authorization. Owner-provided hosted runtime evidence is recorded under Phase 4B.3 below. The nine migrated files and all Phase 4A behavioral gates below remain in force.

### Phase 4B.3 B4–B5 runtime evidence

The owner supplied these results for `admin-attendance-ingress-probe` on `fnb-attendance-dev` (`bxsnyhzcewnzkpcvumlo`). **B5 status is EXECUTED / PARTIALLY VERIFIED.** A dash in the exit column means the owner did not supply a process exit code.

| Check | Status | Observed result | Process exit |
| --- | --- | --- | --- |
| B4 Auth and authorization | **PASS (5/5)** | Anonymous 401, invalid JWT 401, ADMIN 200, MANAGER 403 `ADMIN_REQUIRED`, EMPLOYEE 403 `ADMIN_REQUIRED`. | — |
| B5.1 Independent IPv4 | **PASS** | Independent IPv4 observation obtained. | — |
| B5.2 Baseline | **PASS** | `cf-connecting-ip` and `sb-forwarded-for` matched the independent IPv4. `x-real-ip` absent. `x-forwarded-for` multiple-or-combined. Diagnostic ID `449f3fef-d2c3-4c06-89a0-6131dfdb8aaf`. | — |
| B5.3 Header injection | **PARTIALLY VERIFIED** | Eight requests. Two returned HTTP 403 when injecting `cf-connecting-ip`. Six returned HTTP 200 with expected CF-IP comparison results. The original script required all eight to return 200. The 403 responses provide no handler comparison. | **1** |
| B5.4 Conflicting, combined and malformed forwarding headers | **PASS (3/3)** | Three HTTP 200 results, `BASELINE_PRESERVED`. | **0** |
| B5.5 Alternative network | **PASS (2/2)** | Distinct IPv4 confirmed. Old network comparison false, new network comparison true. | — |
| B5.6 Web | **PASS (tested origin)** | HTTP 200, public-candidate IPv4, `matchesExpected=true`. Diagnostic ID `6cc18adc-d1d5-4599-837b-b87ebc7db377`. | — |
| B5.7 iPhone Expo Go | **PASS (tested path)** | HTTP 200, public-candidate IPv4, `matchesExpected=true`. Diagnostic ID `1ce8cffd-d90a-4b84-b5e1-89cdbe9b8e0d`. | — |
| B5.8 IPv6 | **BLOCKED** | Independent IPv6 connectivity confirmed. Supabase hostname lookup returned no AAAA record. Forced IPv6 curl reported `HTTP 000` with no hosted HTTP response. | **6** |
| B5.9 Rate limit | **OBSERVED** | Ten HTTP 200 responses followed by HTTP 429 on request 11, `Retry-After: 55` seconds. This is a runtime observation, with no global rate-limit guarantee. | **0** |

### Phase 4B.3 B6 ingress trust decision

**PUBLIC_IPV4_TRUST_NOT_ESTABLISHED.** `CF-Connecting-IP` remains the primary candidate. The observed results establish behavior on the tested requests. They leave the hosted ingress integrity guarantee unresolved. The verifier remains blocked and no fallback is permitted to `X-Real-IP`, `X-Forwarded-For`, `Sb-Forwarded-For` or a client-reported IP.

- Cloudflare documents the edge-to-origin header and Worker and Pseudo IPv4 exceptions. Supabase documents `Sb-Forwarded-For` for its Auth rate-limit use case. Neither reference supplies a hosted Edge Function integrity guarantee for this deployment. [Cloudflare HTTP headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/) · [Supabase Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits)
- Duplicate wire headers, requests from disallowed browser origins and Android remain **NOT TESTED**. Hosted IPv6 is **BLOCKED**. Combined header observations do not reveal original wire-level duplicate counts. The observed quota applies to the runtime exercised and is not established globally.
- Supabase gateway logs may retain ingress IP metadata. IPv4 equality indicates a matching observed egress and does not establish physical Wi-Fi association. No production attendance acceptance follows from B4–B5. Real attendance remains disabled. [Supabase log field reference](https://supabase.com/docs/guides/observability/log-field-reference)

After the F4B.2-01 through F4B.2-06 source review corrections, TypeScript and ESLint passed, Jest recorded **144 PASS / 33 SKIPPED / 0 FAIL**, and Deno 2.9.8 frozen check, lint and probe tests recorded **11 PASS / 0 FAIL**. Tests cover mocked background transitions, timeouts, caller abort, slow and invalid request bodies, quota rollover and concurrent authorization. The source guard inspects the local adapter. Neither test type establishes live Auth/RLS behavior or ingress provenance. Actual account-switch cancellation needs a caller that binds an AbortController to the SessionProvider user and intent. The previous offline Web export bundled 919 modules and Expo Doctor recorded **19/20**. Those two gates were not rerun for these corrections. The GPS foundation has no attendance route.

The Vietnamese source strings passed strict UTF-8 decoding. Windows PowerShell 5.1 default `Get-Content` reproduced the mojibake, and `Get-Content -Encoding UTF8` read the same source correctly. Use explicit UTF-8 for review source and bundle exports. The source strings were preserved.

### Phase 4B.3 B5.6/B5.7 — historical client harness procedure

The former route `/ingress-diagnostics` required a development bundle, the development project URL (`bxsnyhzcewnzkpcvumlo.supabase.co`), and an ADMIN profile matching the authenticated session UID. The following records the procedure used before B7.1 removed the route.

1. **B5.6 Web** — Run `npx expo start --web`. Sign in as ADMIN at the exact origin printed by Expo, then navigate to that origin plus `/ingress-diagnostics` in the same browser. The exact scheme, host and port must already be allowed by the deployed probe's CORS configuration. Press **Chạy chẩn đoán** once.
2. **B5.7 iPhone** — Run `npx expo start --go`. Connect the iPhone and development machine to the same reachable LAN, scan the Expo Go QR code, and sign in as ADMIN. Open the Expo Go development URL printed by Metro with `/--/ingress-diagnostics` appended, for example `exp://<metro-host>:<port>/--/ingress-diagnostics`. Use the actual Metro address, and open it as a link on the iPhone. Press **Chạy chẩn đoán** once.
3. Record only platform, network label, HTTP status, diagnostic ID, sanitized observations and trust status. Expected success is HTTP 200 and `PUBLIC_IPV4_TRUST_NOT_ESTABLISHED`. A mismatch or non-IPv4 observation is diagnostic data. A Web CORS block may hide the HTTP status, so the UI shows a generic transport error. If CORS prevents testing, record the blocker and leave the Edge configuration unchanged.
4. When the harness is no longer needed, remove `app/ingress-diagnostics.tsx`, `src/phase4/IngressDiagnosticScreen.tsx`, `src/phase4/ingressDiagnosticContract.ts`, `src/phase4/ingressDiagnosticService.ts`, `src/styles/ingressDiagnostic.styles.ts` and `tests/phase4b.ingressDiagnostic.test.ts`. Restart Metro with `npx expo start --clear` and verify the route no longer opens. Retire the deployed probe separately under its existing owner-approved removal procedure.

The app fetches the comparison from ipify only after the explicit button press and sends it as `expectedIpv4` on the probe request. It does not render or persist the raw value. ipify and Supabase necessarily receive network information, and browser developer tools can expose HTTP traffic, including request bodies and authorization headers. Do not share network captures or browser traces. The owner completed B5.6 and B5.7 as recorded above.

### Phase 4B.3 B7 cleanup and verification

**Phase 4B.3 COMPLETED WITH DOCUMENTED LIMITATIONS.** B5 remains **EXECUTED / PARTIALLY VERIFIED**. IPv4 verifier activation is **BLOCKED** and real attendance remains **DISABLED**.

**B7.1 LOCAL CLEANUP COMPLETE.** B7.1 removed the six harness files listed above, the deployable probe and its configuration stanza. All six original probe files were hashed and matched against their archived copies before deletion, then verified again against [SHA256SUMS](archive/phase4b3/ingress-probe/SHA256SUMS). No active source references remained. Typecheck and ESLint passed. The B7.1 Jest regression recorded **144 PASS / 33 SKIPPED / 0 FAIL** across 21 passed and 6 skipped suites. The historical harness run had **152 PASS / 33 SKIPPED / 0 FAIL**, including the eight now-removed harness tests. The historical Deno probe count was **11 PASS / 0 FAIL** and was not rerun against the archive. Offline Expo Web export passed with 919 modules, with no diagnostic route, screen or probe identifiers in the emitted JS, HTML or JSON. B7.1 verification was local.

**B7.2 REMOTE CLEANUP COMPLETE.** The owner confirmed that the Supabase Dashboard for `fnb-attendance-dev` (`bxsnyhzcewnzkpcvumlo`) showed exactly three remaining Edge Functions, `admin-create-employee`, `admin-map-tiles`, and `admin-places-proxy`. The owner confirmed removal of `admin-attendance-ingress-probe`, `ATTENDANCE_PROBE_PUBLISHABLE_KEY`, and `ATTENDANCE_PROBE_WEB_ORIGINS`, and confirmed that `GEOAPIFY_API_KEY` and `TILE_TOKEN_SECRET` remain present. The owner reported HTTP 404, `Diagnostic endpoint retirement: PASS`, and exit code **0** for the endpoint retirement test.

**B7.3 WEB REGRESSION COMPLETE.** The owner reported **8/8 PASS**.

1. ADMIN login
2. Branch directory
3. Branch map loading
4. Address search
5. Employee directory
6. Shift directory
7. Work schedules
8. Removed `/ingress-diagnostics` route is no longer accessible

Checkpoint validation passed typecheck, lint, Jest (144 passed, 33 skipped), offline Expo Web export and its diagnostic-reference scan, and all six archive checksums. The nine migrations and the three Phase 2 function directories and configuration are unchanged from `af4bf0b`.

B7.2 and B7.3 are owner-provided evidence. Codex performed local checkpoint validation only. Post-cleanup device regression, employee creation at runtime, hosted IPv6 acceptance, and full CORS security verification remain unverified.

### Historical owner-approved development procedure

This procedure records the retired diagnostic window. The development endpoint has been removed.

1. Review the full function-local source and lockfile. Obtain separate approval to deploy and execute the probe on `fnb-attendance-dev` only. Confirm the Auth signing configuration, gateway JWT compatibility, exact routes in scope, platform-log access and retention. Configure the publishable key and only the approved exact Web origins. Verify ADMIN self-read with the existing policy. A failure blocks the probe without any RLS change.
2. On company Wi-Fi and another network, including cellular if available, determine the public IPv4 independently on the same device and connection close to the time of the diagnostic request. Use that IP only as the comparison input. Record sanitized match/classification outcomes and a correlation ID. An IPv6-only result should be classified without a forced IPv4 match.
3. Use the standard project-hosted URL first. Repeat for separately approved alternate routes actually configured, if any. Exercise normal requests, no comparison, each fixed forwarding header with documentation-range synthetic values, conflicting headers, duplicate/combined values and malformed values. Header handling varies by client, proxy and runtime. Confirm that caller-supplied values cannot produce a false match for the ingress candidate on the tested route. A match for a fallback header grants no trust. Include Desktop Web, narrow Web and iOS Expo Go when available. Android remains untested until a device is available.
4. Check anonymous, invalid/expired, EMPLOYEE and MANAGER denial, ADMIN success and a rate-limited response on the same instance. None of these calls should write application data. Do not infer global limits or untested ingress behavior from one instance or route.
5. End the diagnostic window, remove the deployed function through the owner-approved procedure, verify that the route stops serving the probe and remove probe-only configuration. Retain sanitized findings only. Obtain Supabase confirmation about ingress guarantees before using any candidate for attendance.

Example for a later approved PowerShell 7 session. Obtain the user's short-lived JWT from the owner's authenticated development session and enter it in the masked prompt. Do not paste it into a command argument, save it in a file or enable HTTP tracing. The publishable key is entered locally. Output contains only the status and, on success, the sanitized probe response.

```powershell
$probeToken = Read-Host 'Development user access token' -MaskInput
$probeKey = Read-Host 'Development publishable key' -MaskInput
$probeExpected = Read-Host 'Independent comparison IPv4 (blank to omit)'
try {
  $probeHeaders = @{ Authorization = "Bearer $probeToken"; apikey = $probeKey }
  $probeBody = if ($probeExpected) { @{ expectedIpv4 = $probeExpected } } else { @{} }
  $probeResult = Invoke-WebRequest -Method Post -SkipHttpErrorCheck -MaximumRedirection 0 `
    -Uri 'https://bxsnyhzcewnzkpcvumlo.supabase.co/functions/v1/admin-attendance-ingress-probe' `
    -Headers $probeHeaders -ContentType 'application/json' -Body ($probeBody | ConvertTo-Json -Compress)
  $probeResult.StatusCode
  if ($probeResult.StatusCode -eq 200) { $probeResult.Content }
} finally {
  Remove-Variable probeToken, probeKey, probeExpected, probeHeaders, probeBody, probeResult -ErrorAction SilentlyContinue
}
```

To exercise the header cases during that window, use only TEST-NET values such as `192.0.2.11` and `198.51.100.22`. Use a combined value for the list case. Record duplicate wire fields as **NOT RUN** if the client cannot send them separately. The successful probe response confirms how the runtime represented that request. It does not establish what every ingress path guarantees.

Branch `phase4/attendance`, base `c9b9137`. Existing migrations are unchanged. The owner applied the ninth migration. The owner also executed the negative live suite and submitted the rollback-only probe. The Phase 4A documentation freeze made no remote changes and reran no tests.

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
