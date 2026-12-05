# Phase 4A · Acceptance record

**IMPLEMENTED / MIGRATED / PARTIALLY VERIFIED**

## Phase 4B.4B disabled boundary verification

**Phase 4B.4B: IMPLEMENTED LOCALLY / SOURCE REVIEWED / RUNTIME ACCEPTANCE PENDING.** Independent R3 review recorded **NEW-01–03: SOURCE CORRECTIONS ACCEPTED.** **OWN-01–03: SOURCE CORRECTIONS ACCEPTED.** **OWN-04: OPEN.** **HCV: COMPLETED WITH DOCUMENTED LIMITATIONS.** **Migration deployment: NOT AUTHORIZED.**

The baseline is `01f52b1484b596fdc4f84f40e9e4b27cd9bb754c`. The nine existing migrations remain unchanged. The new migration has no operational evidence writer. IPv4 remains **PUBLIC_IPV4_TRUST_NOT_ESTABLISHED** and verifier activation is **BLOCKED**. Real attendance remains **DISABLED**.

The Jest source-contract suite checks the proposed DDL, cutover, hard disable, credential boundary, and native harness structure. It does not execute PostgreSQL. The rollback-only native harness requires a guarded disposable Phase 4A database with exactly the original migrations and runs the new migration inside its transaction. It prepares dependency and late catalog-assertion failure cases, checks version backfill and mutation behavior, preserves V1 and tests V2 constraints and one-way consumption, rejects activation, tests the policy epoch, and exercises Phase 2/3 mutation paths. PostgreSQL execution, atomic rollback assertions, and concurrency remain **NOT RUN** until a suitable isolated target is approved. [Static suite](../tests/phase4b4b.migration.test.ts) · [Native rollback harness](../tests/sql/phase4b4b.boundary.rollback.sql)

The Phase 4A migration source suite remains a historical test of the first nine migrations. The native `phase4a.local.sql` and `phase4a.concurrency.mjs` harnesses, `phase4a.fail-closed.rollback.sql`, and the historical `supabase.phase4a*.integration.test.ts` suites and live runner target the pre-cutover contract. Do not run them unchanged against the cutover schema to verify legacy RPC behavior. Their evidence is retained below.

### Mandatory pre-deployment gates

1. Independently confirm the exact project and migration history. Only with separate authorization, run the review-only catalog and count queries as the actual migration login and effective principal in a read-only transaction. Verify the project reference and exposed schemas independently because the SQL session may show only a generic database name and may not expose PostgREST configuration. Review effective ACLs and role membership paths, including PostgREST `authenticator`. Stop on unexplained privileges, dependencies, or legacy state. [Hosted read-only preflight](../tests/sql/phase4b4b.hosted.preflight.read-only.sql)
2. Verify the actual migration login and effective creator, bootstrap OID and grantor identity, and scope of the trusted administration exception. Confirm that the approved role creation, ownership transfer, and grantor-qualified cleanup work on an approved isolated target. Keep existing owners. The sole permitted hosted residual grant is the exact bootstrap ADMIN-only tuple. Any unexpected role or ACL aborts. [Hosted ownership contract](PHASE4_DESIGN.md#hosted-ownership-compatibility)
3. Rehearse the exact Supabase CLI version and migration submission path on an approved isolated target. Confirm one transaction for the migration and history write, with intact DO-block splitting. Review lock and table-rewrite duration, backfill volume, an outer statement deadline, Phase 2/3 trigger compatibility, read projections, and uninterrupted access for legitimate readers. The migration requests a three-second timeout per lock acquisition. It does not bound the total backfill duration. [Supabase migration transaction behavior](https://supabase.com/blog/how-a-new-branch-gets-its-config-migrations-and-functions)
4. Approve the maintenance interruption before removing `service_role` execute. Establish and test isolated server credentials separately before any future operational grant. Trusted ingress on the exact route, all four factors, and the remaining database and device acceptance gates are prerequisites for activation. This implementation authorizes no hosted probe, migration, fixture, credential, or operational grant.

### Ownership and callable-path review procedure

Capture SQL Editor and actual CLI evidence separately with the hosted read-only preflight. Record the login, effective principal, full server version, bootstrap OID and role name, membership grantors and options, principals able to assume or administer `postgres`, schema access, object owners, default ACLs, and all nine exact migration versions. An existing `attendance_boundary_owner` conflicts with the migration. An empty creator self-grant setting is required. NULL or unavailable metadata blocks approval. Rehearse creation, transfer, temporary-grant removal, and the final version-specific assertion on an isolated target with equivalent privileges. A PostgreSQL 15 superuser rehearsal does not establish hosted PostgreSQL 17 behavior.

Match inventory results to the expected legacy submission, maintenance, read, and helper signatures. Review dependencies, all application-callable definer routines, differently named wrappers, trigger functions, views and rules, Data API exposed schemas, role assumption paths, external callers, and Cron jobs. Inspect routine bodies and job commands privately where needed. The migration allowlist checks attendance-prefixed signatures across schemas and ACLs on known objects. Catalog dependencies and body-text signals miss dynamic SQL, generated names, indirect calls, external consumers, and some function-body dependencies. Unexplained paths block deployment. The read-only source deliberately returns no routine bodies, job commands, or fixture identifiers.

### Independent review Round 2 follow-up

- **F02-R2.** The migration asserts enabled, unforced RLS on all nine tables, no application `USAGE` or `CREATE` on the private schema, and execute on both read RPCs for `authenticated` only among application roles. It checks direct helper and read ACLs, inherited privileges, owner authority, and identities reachable through `SET ROLE`. PostgreSQL 15 uses membership for the role assumption check. PostgreSQL 16+ uses the `SET` membership option, and PostgreSQL 17+ checks `MAINTAIN` separately. The expected PostgREST role switch is preserved only to independently checked application roles. Catalog checks do not verify externally configured identities or future membership changes. Review administrative grant chains and actual Data API role switching before deployment. [ACL and role assertions](../supabase/migrations/202612050001_phase4b_disabled_attendance_boundary.sql) · [PostgreSQL role privileges](https://www.postgresql.org/docs/16/functions-info.html) · [PostgreSQL 17 table privileges](https://www.postgresql.org/docs/17/ddl-priv.html)
- **F04-R2.** The disposable harness tests initial consumption paired separately with ID, request, policy, context digest, and protocol mutations. It exercises unauthorized policy, verification, and provider writes, compares ACLs across the nine tables, and invokes the read RPCs under allowed and denied roles. Each negative case identifies its specific failure. Migration rollback cases check both SQLSTATE and primary error message. **SQL execution, forced rollback, and concurrency remain NOT RUN.** [Disposable rollback harness](../tests/sql/phase4b4b.boundary.rollback.sql)
- **F05-R2.** In one bounded read-only transaction, capture original timeouts before local overrides, then inventory rewrite-target sizes, locks, blockers, transaction ages, state, and wait events. Exact row counts follow the operational inventory. Make sure the authorized principal can see the required rows and activity for all targets. If counts fail, metadata is hidden, or activity for a reported lock is missing, stop and obtain an authorized view before interpreting the result. If size, scan time, or rewrite and WAL headroom falls outside the approved rehearsal envelope, defer for an operator plan. Review and clear relevant locks, blocking sessions, prepared locks, and long or idle transactions before any apply. The preflight does not cancel sessions. These point-in-time observations cannot guarantee future lock acquisition or rewrite success. Cron remains separately gated. **Hosted preflight not executed.** [Operational preflight](../tests/sql/phase4b4b.hosted.preflight.read-only.sql)

### Hosted ownership revision evidence

The following is owner-provided preflight evidence for `fnb-attendance-dev` (`bxsnyhzcewnzkpcvumlo`). It predates the local ownership revision and does not establish hosted DDL behavior.

| Preflight area | Owner evidence and limits |
|---|---|
| HCV.1 · Server, editor and bootstrap | PostgreSQL 17.12 (`170012`). SQL Editor showed read-only with `session_user = current_user = postgres`, and `createrole_self_grant` was an empty string. Bootstrap is `supabase_admin`, OID 10, SUPERUSER true. The earlier editor preflight showed `postgres` SUPERUSER false and CREATEROLE, LOGIN, INHERIT, BYPASSRLS, CREATEDB and REPLICATION true. Private USAGE and CREATE were present and the boundary owner was absent. |
| HCV.2.1 · Direct grants | Focused inventory returned exactly ten records, all granted by OID 10. `postgres` has ADMIN, INHERIT and SET true for `anon`, `authenticated`, `authenticator`, `pg_create_subscription`, `pg_monitor`, `pg_read_all_data`, `pg_signal_backend` and `service_role`. Its `supabase_privileged_role` grant has ADMIN false, INHERIT and SET true. Exactly one direct `cli_login_postgres` → `postgres` membership has ADMIN and INHERIT false and SET true. |
| HCV.2.2 · Reachability and ownership | Scoped creator reachability returned two principals other than `postgres`. `cli_login_postgres` has LOGIN, MEMBER and SET true, with SUPERUSER, USAGE and ADMIN authority false. `supabase_admin` has all six true. Superuser results do not establish direct membership rows. No unexpected application principal was observed within the query scope. The earlier broader 17-row snapshot had clipped grantors and showed the expected three authenticator SET paths. The 25-object ownership inventory showed 13 tables, ten routines and `private` owned by `postgres`. `public` is owned by `pg_database_owner`. |
| HCV.4.3 · CLI login attributes | Owner-observed SQL Editor evidence from fnb-attendance-dev (bxsnyhzcewnzkpcvumlo) returned exactly one row. **8/8 PASS.** role_name = cli_login_postgres, can_login = true, is_superuser = false, role_inherit = false, can_create_role = false, can_create_db = false, can_replicate = false, bypass_rls = false. Together with HCV.1 and HCV.2 this verifies the full login attributes and exact direct membership contract at the time observed. The actual migration connection remains **UNVERIFIED** and future managed-login configuration remains outside this observation. |
| HCV.3 · CLI query and source | CLI 3.4.0 linked project ref matched and supports `--remote`, `--file` and `--read-only`. The original multiline JSON query returned `[{}]`, exit 0. Simple SELECT 1 text output succeeded. Multiline text identity output was incomplete, exit 0. The SQL file with text casts succeeded, exit 0. It returned database `postgres`, session and effective user `supabase_read_only_user`, version `170012`, read-only on and an empty, non-NULL self-grant setting. The linked query uses the Management API. The migration path can request a login role and issue SET SESSION ROLE postgres for `cli_login_*` usernames. Dry-run shares that initialization. No dry-run was executed. Actual migration principal, hosted role creation, ownership transfer and cleanup remain unverified. [Pinned CLI release commit](https://github.com/supabase/cli/commit/ac6b3b6b68d76e1a70d5f9b0073fea7524b80374) |
| ACLs | Eight tables × four roles gave 32/32 expected RLS, read, write, attach and MAINTAIN results. Only authenticated had session reads. All four lacked private schema access and private helper execute. Expected legacy service execute and both authenticated read grants were present. The expanded default inventory had 72 partly visible rows, with public defaults including TRUNCATE, TRIGGER, REFERENCES and MAINTAIN for some roles. Focused postgres-global and private defaults returned zero rows. Built-in defaults still apply. |
| Callable paths and HCV.4.2 | Twelve candidates, all postgres-owned, comprised ten attendance routines and the two Phase 3 update/cancel routines. Seven were definers and five invokers. Both Phase 3 RPCs matched all eight effective EXECUTE values. Authenticated true, anon/authenticator/service_role false for each. These are catalog results. Both public legacy RPCs exist and the corrected dependency query found zero incoming entries. The original query failed with SQLSTATE **42725** on concatenation with an internal char. Explicit casting resolved it. Catalog inspection cannot exclude indirect calls. |
| Legacy state and HCV.4.1 | Expected 9, actual 9, exact version/name pairs 9, missing 0, unexpected 0, name mismatches 0. This verifies hosted migration metadata. It does not verify executed SQL bytes. One policy row. Zero requests, challenges, sessions, provider transactions, verification results, trusted verifiers and session audit rows. Seven proposed V2 conflict checks returned false. |
| Rewrite and locks | Assignments 3 rows/88 kB, branches 2/48 kB, employees 2/64 kB, profiles 3/32 kB and schedules 3/176 kB. Total 13 rows/408 kB. No relevant relation locks observed on the five context tables. SQL Editor statement timeout was 120000 ms and deadlock timeout 1000 ms. Lock, idle-transaction and transaction timeouts were zero. These observations are point-in-time and do not guarantee later lock acquisition or rewrite success. |
| Consumers | No Cron extension, schema, or job table. Cron database set to `postgres`, so the job query was not applicable. The repository inventory found 101 matching lines across 13 files, no active runtime or scheduled consumer, and three database-internal helper calls. Two disappear with legacy submission and one remains in overdue maintenance. Owner external-consumer checklist **5/5**, with no known dependency. This is owner attestation. Maintenance interruption still requires approval. |

**HCV COMPLETED WITH DOCUMENTED LIMITATIONS.** OWN-04 remains open. The actual migration principal, hosted creation/transfer/cleanup, isolated PostgreSQL 17 rehearsal, native SQL, forced rollback, concurrency, maintenance interruption approval, and separate deployment authorization remain gates. The owner confirmed 5/5 external consumer checks. Maintenance interruption has not been separately approved.

The [PG15 rollback harness](../tests/sql/phase4b4b.boundary.rollback.sql) retains the original guard. The [PG17 creator harness](../tests/sql/phase4b4b.ownership.pg17.rollback.sql) requires a quiescent isolated loopback cluster, a bootstrap superuser distinct from non-superuser `postgres`, the native fixture adapter and original nine migrations installed under that creator, an attested database name, and no preexisting boundary or harness fixture roles. It separates direct and CLI positive paths by savepoints. Catalog snapshots verify no residual role, membership, ownership or legacy ACL changes after rollback. Phase 2 and 3 checks compare the exact rows' versions before and after mutation. Bootstrap observes the policy epoch outside the publisher session so the fixture adds no control access to the publisher or runtime roles.

PG17 fault injection uses supported SQL in the disposable harness. CREATE ROLE and role grants do not fire DDL event triggers, and a non-bootstrap grantor requires an administrative grant of its own. An early bootstrap tuple with only a wrong grantor is therefore not an isolated injectable case. Changing bootstrap ADMIN before temporary cleanup can fail earlier at authorization. The harness tests these two conditions as separate catalog assertions after successful transfer and cleanup. Other drift cases require the exact migration SQLSTATE and message. PostgreSQL execution, forced rollback and concurrency are **NOT RUN**. [PostgreSQL event trigger scope](https://www.postgresql.org/docs/17/event-trigger-matrix.html)

### Phase 4B.4B.3-R3 fixture review

Static assertions passed locally and executable harness sources are prepared. Native fixture preparation, SQL execution, isolated PostgreSQL 17 rehearsal, forced rollback, concurrency and revised hosted preflight are **NOT RUN**. The actual migration principal and hosted role creation, ownership transfer and temporary-access cleanup remain unverified. Maintenance interruption approval and separate deployment authorization remain pending.

Recommended next activity is Phase 4B.4C design-only work with the tenth migration still unapplied.

#### R3 checkpoint push safety verification

GitHub metadata returned zero Actions workflows, repository webhooks, deployments and deployment environments. The installed-integration API request returned **HTTP 401**.

- **PSV.1.** The owner observed “No installed GitHub Apps” on the `mydung1233` personal account. Installed applications observed were zero.
- **PSV.2.** In Supabase Organization Integrations for mydung1233's Org, the GitHub section displayed “Add connection” and the Vercel section displayed “Install Vercel integration.” The owner observed no connected GitHub repository and no installed Vercel integration.
- **PSV.3 · 5/5 CONFIRMED.** The owner confirmed no connection between fnb-attendance and Vercel, Netlify, Railway, Render or another external deployment service, no external CI/CD for the repository, no script, bot or scheduled task applying migrations on new GitHub commits, no external service with credentials for automatic Supabase deployment, and deliberate database and Edge Function deployments through separate commands.

**PSV accepted for the existing branch push.** The evidence consists of scoped dashboard observations and explicit owner confirmation. An exhaustive independent external audit remains outside that scope. **Migration deployment: NOT AUTHORIZED.**

- **NEW-01.** The legitimate behavior block uses `v_` variables and aliased column references. The INSERT targets retain their actual column names. Explicit bindings on the branch UPDATE and schedule SELECTs preserve the exact-row version comparisons and the CANCELLED assertion. Source inspection found no proven ambiguous reference in the previous block. In particular, INSERT VALUES used the fixture variables and the work schedule table has no `schedule_id` column. The other PL/pgSQL blocks were reviewed for equivalent conflicts. Policy publication now names its target columns and qualifies its source. The failed publication checks unique violation, the primary key constraint and the primary message, then compares the persisted epoch outside the publisher session. Sequence values can still have gaps.
- **NEW-02.** The Phase 4A bootstrap includes a PG15-only target guard, so PG17 has a separate guarded preparation file. The Phase 4A freshness check is data-only and runs after the PG17 target and catalog prerequisites. The harness checks pre-cutover schema and object ownership, native Auth access, legitimate role switching, legacy RPC signatures and execute grants, and absence of cutover objects before creating fault hooks or invoking the tenth migration. The positive paths verify separate direct and CLI sessions, removal of temporary transfer privileges, the exact five transferred objects, legitimate Phase 2 and 3 behavior and policy publication. Fault hooks run under bootstrap authority at eligible ALTER FUNCTION and REVOKE commands. Alternate grantors receive their own ADMIN grant and negative migrations compare SQLSTATE and primary message before checking the rolled-back membership, ownership and ACL baseline. C locale keeps the exact message checks reproducible. Scoped catalog tests remain distinct from migration rejections.
- **NEW-03.** The hosted role inventory explicitly selects `cli_login_postgres` independently of the connection identities and includes all seven Boolean role attributes. Static Jest checks cover the query's explicit role and attribute selection. The revised batch retains read-only mode, timeouts, the existing inventories and final ROLLBACK. Hosted execution of the revised batch is **NOT RUN**.

#### Preparing a separately authorized native PostgreSQL 17 fixture

Use an existing, quiescent, dedicated PostgreSQL 17 test cluster only after independent owner approval of the target and source. Verify that the selected port is bound directly by the native server on `127.0.0.1`. Never use a proxy, tunnel, forwarded port or Supabase connection. Clear connection-service and session-option overrides and use `psql -X` with explicit host, port, database and login. Use the cluster's OID-10 bootstrap superuser, which must have been initialized under a name other than `postgres`. The standard `btree_gist` extension must already be available.

On that separately authorized cluster, provision `postgres` with `CREATE ROLE postgres LOGIN CREATEROLE NOSUPERUSER;` as bootstrap. Create a fresh database such as `phase4b4b_test_review` owned by `postgres`, with the exact database comment `Phase 4B.4B disposable native PostgreSQL 17 fixture only`. Use empty native database defaults, with no application schemas, event triggers or application and harness fixture roles. Keep the cluster exclusive for the entire rehearsal. The role grants and ownership snapshots are cluster-wide.

For both files below, pass `-v phase4b4b_disposable=YES -v phase4b4b_database=phase4b4b_test_review` to the independently verified bootstrap connection. Use the actual authorized database name in both the connection and the variable.

1. The [PG17 preparation script](../tests/sql/phase4b4b.pg17.prepare.sql) verifies the [PG17 target guard](../tests/sql/phase4b4b.pg17.target.sql) and empty prerequisites. It provisions native Auth and runtime roles, with SET-only application switching, and includes exactly the nine original migrations as the non-superuser owner. This preparation persists in the disposable database. On any failure stop and use a fresh, separately authorized fixture.
2. Start a fresh bootstrap connection on the same target and invoke the [PG17 rollback harness](../tests/sql/phase4b4b.ownership.pg17.rollback.sql). Negative cases roll back to their own savepoints. Both positive cutovers are also rolled back, and the outer ROLLBACK discards fixture roles and hooks. If the script stops on an error, close the connection to roll back.

Local R3 checks inspect source and verify integrity. The preparation and rollback sources are executable by `psql` on the approved fixture. Preparation, native SQL, forced rollback, concurrency and isolated PostgreSQL 17 rehearsal are **NOT RUN**. OWN-04 is open. **PUBLIC_IPV4_TRUST_NOT_ESTABLISHED.** IPv4 verifier activation stays blocked and real attendance stays disabled. GPS, PUBLIC_IPV4, FACE_1_TO_1 and LIVENESS remain mandatory.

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

## Historical Phase 4A owner-confirmed development evidence

This section describes the pre-4B.4B database contract. The legacy execute grants below are historical. The approved local cutover has not been applied.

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
