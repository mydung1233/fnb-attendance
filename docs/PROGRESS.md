# Progress

## Phase 1 — foundation and authentication

Status: Phase 1 is complete by owner-confirmed device and Supabase evidence. Phase 2 is a local implementation draft on a dedicated branch and has not been deployed.

- [x] Expo + React Native + TypeScript foundation
- [x] Expo Router
- [x] Supabase client and persisted session
- [x] Login and dashboard screens
- [x] Role model: ADMIN, MANAGER, EMPLOYEE
- [x] `.gitignore` and `.env.example`
- [x] `AGENTS.md` and project documentation
- [x] SQL migration, grants, revokes, RLS policies
- [x] Add follow-up `service_role` grants migration for Admin bootstrap
- [x] First-admin bootstrap script
- [x] Run `supabase link --project-ref bxsnyhzcewnzkpcvumlo`
- [x] Run `supabase db push --dry-run --remote` (remote is up to date)
- [x] Apply follow-up grants migration remotely (confirmed by project owner)
- [x] Verify `public.profiles` exists on the remote project (confirmed in Supabase Dashboard)
- [x] Bootstrap and verify the first Admin profile
- [ ] Verify the first admin login in the development project through Expo Go
- [ ] Verify Login → Dashboard → Logout on a physical device
- [ ] Verify persisted session after closing and reopening the app
- [ ] Verify RLS/RBAC manually for ADMIN, MANAGER, and EMPLOYEE
- [x] Upgrade Expo SDK 54 directly to SDK 58 with a dedicated Git branch
- [x] Verify Expo SDK 58 dependency compatibility with the installed dependency tree
- [x] Validate the bootstrap script syntax, existing-user resolution, and post-create profile verification
- [x] Require exact UID and explicit confirmation before elevating an existing Authentication user
- [x] Add deterministic tests for existing-user bootstrap and repeated runs
- [x] Add deterministic RBAC tests
- [x] Add opt-in Supabase Authentication/profile integration test
- [x] Run typecheck and lint
- [x] Run unit tests (`6 passed`, integration suite intentionally skipped without test credentials)
- [ ] Run `npm run test:integration` with a dedicated Admin test account
- [x] Fix auth state/profile loading deadlock and Login â†’ Dashboard navigation
- [x] Add regression tests for sign-in navigation, session recovery, profile failure, logout, and all three roles
- [x] Complete automated Phase 1 acceptance review without changing database or Admin account
- [x] Complete real-device Login â†’ Dashboard â†’ Logout and session persistence acceptance (user-confirmed on Expo Go SDK 58)
- [x] Complete real Supabase integration test with dedicated ADMIN, MANAGER, and EMPLOYEE accounts
- [x] Complete manual RLS/RBAC matrix for ADMIN, MANAGER, and EMPLOYEE (owner-confirmed)
- [x] Prepare opt-in live RLS/RBAC test and confirmed-account cleanup scripts (not executed without owner confirmation)
- [x] Record user-confirmed device smoke test in `docs/PHASE1_ACCEPTANCE.md`
- [x] Fix Windows RLS runner `spawn EINVAL` by launching Jest through `process.execPath`
- [x] Add runner smoke/regression tests and remove service/database secrets from the child environment
- [x] Separate live Supabase tests from `jest-expo` with a Node test environment
- [x] Add native-fetch/Auth/profile preflight for the three live role sessions
- [x] Re-run live RLS/RBAC tests after the preflight fix (5/5 owner-confirmed)
- [x] Correct anonymous-access assertions to require PostgreSQL `42501` and verify no data mutation
- [x] Make Windows hidden-password input chunk-safe and support temporary PowerShell credential variables

## Verification notes

- Installed tree: Expo SDK `58.1.0`, React Native `0.88.1`, React `19.3.0`, Expo Router `58.0.33`, React Native Reanimated `4.7.1`, React Native Worklets `0.13.0`, TypeScript `6.0.3`, Jest `30.5.2`, Jest Expo `58.0.16`, and AsyncStorage `2.2.0`.
- `npx expo install --check` could not complete because the registry request returned `fetch failed`; it made no changes.
- The original Phase 1 migration omitted table privileges for `service_role`; the new follow-up migration grants only `SELECT`, `INSERT`, and `UPDATE` on `public.profiles`.
- A previous `supabase db push --dry-run --remote` reported no pending migrations; the final repeat was blocked by missing `SUPABASE_DB_PASSWORD` before database comparison and made no changes.
- `supabase migration list --remote` reports local and remote `202611300001` and `202612010001`.
- Final migration-list check confirms both migrations are synchronized; the separate `db push --dry-run --remote` check made no changes but could not connect because `SUPABASE_DB_PASSWORD` was not available in the terminal.
- The public Data API rejects anonymous `profiles` access and `has_role` execution with `42501`, consistent with the RLS/grant design.
- Full authenticated profile verification requires the Admin test account and is documented in `docs/SUPABASE.md`.
- `supabase db diff`/`db dump` require Docker; Docker remains intentionally unused.
- The new service-role grants migration is applied and local/remote migration history is synchronized; no migration is rerun by the bootstrap script.
- Existing Admin bootstrap requires explicit `ADMIN_EXISTING_USER_ID` and `ADMIN_CONFIRM_EXISTING_USER=YES`; the script never changes an existing user's password.
- The project owner confirmed that the Admin Authentication user exists and its `public.profiles.role` is `ADMIN`.
- `.env.local` is ignored by `.gitignore`; `.env.example` remains intentionally trackable.

## Security audit

Before upgrade, `npm audit --omit=dev` reported 17 vulnerabilities (12 moderate, 5 high, 0 critical). After SDK 58, it reports 3 moderate production vulnerabilities through `expo` → `@expo/fingerprint` → `minimatch`, with no high or critical production findings. No `npm audit fix --force` was used. The remaining findings are build/tooling transitive dependencies; keep build inputs trusted and revisit them in a future Expo-compatible maintenance update.

## Expo SDK 58 upgrade

- [x] Create local restore checkpoint before upgrade: commit `7f1b679` (`chore: checkpoint before Expo SDK 58 upgrade`)
- [x] Read official Expo SDK 55–58 release notes and versioned SDK 58 references
- [x] Create branch `upgrade/expo-sdk-58`
- [x] Update dependencies directly from SDK 54 to SDK 58 without installing intermediate SDKs
- [x] Run `npx expo install --fix`
- [x] Run `npx expo-doctor@latest` (20/20 checks passed)
- [x] Fix missing `react-native-web` required by Expo Router web Metro bundling
- [x] Verify Metro export for web (860 modules bundled successfully)
- [x] Preserve Supabase schema, migrations, RLS, Admin account, and mobile anon-key usage

## Current verification commands

- `npm run typecheck`: passed
- `npm run lint`: passed
- `npm test`: passed (`6 passed`; cloud integration intentionally skipped without opt-in credentials)
- `npx expo export --platform web --output-dir .expo/metro-smoke-sdk58`: passed
- `npx expo config --type public`: resolved `sdkVersion: 58.0.0`, Metro web bundler, and Expo Router plugin
- `npx supabase migration list --remote`: `202611300001` and `202612010001` Local/Remote synchronized
- `npx supabase db push --dry-run --remote`: remote is up to date; no migration was applied by this verification
- `git check-ignore -v .env.local`: ignored by `.gitignore`

## Live RLS runner fix

The previous `AuthUnknownError: "undefined" is not valid JSON` occurred while the live suite was loaded through the Expo Jest preset. The runner now uses [jest.integration.config.js](../jest.integration.config.js) with `testEnvironment: node` and no Expo setup for backend tests, while the regular unit-test configuration remains `jest-expo`.

Before Jest starts, [phase1-rls-preflight.mjs](../scripts/phase1-rls-preflight.mjs) validates the public URL/key, checks native Node fetch connectivity, and sequentially verifies sign-in, matching profile UID, and expected role for ADMIN, MANAGER, and EMPLOYEE. Authentication failures stop immediately with a role-specific status-only message. The owner subsequently confirmed the live preflight and five-test RLS/RBAC suite passed with real credentials.

## Authentication state fix

## Final Phase 1 sign-off

The owner confirmed Expo Go SDK 58 device testing at 9/9 PASS and live Supabase preflight for ADMIN, MANAGER, and EMPLOYEE plus the corrected RLS/RBAC suite at 5/5 PASS. Profile names and roles were verified restored after live tests. Temporary MANAGER and EMPLOYEE accounts were subsequently cleaned up by the owner; the ADMIN account was excluded and remains intact. Phase 1 acceptance was recorded at commit `272418dfe96016b4e825460b9b4fb9ca419d1c58`.

The hidden input handler processes every character in a received chunk, including a pasted password followed by Enter, and handles backspace without echoing content. Auth failures include only the Supabase Auth code and HTTP status.

The first real live run reached preflight successfully for all three roles and passed profile reads, profile updates, role-escalation prevention, and session/logout. Its anonymous-access assertion expected no error, while the deployed migration intentionally revokes all `profiles` privileges from `anon`; the observed `42501` was therefore the expected security behavior. The test now requires that exact code, requires no returned data, exercises anonymous UPDATE, and verifies via an authenticated ADMIN read that the target profile is unchanged. The owner reran the corrected suite successfully at 5/5 PASS.

- `onAuthStateChange` now updates only the in-memory session synchronously; it does not call Supabase APIs or await profile queries inside the callback.
- Profile loading runs separately, validates the session user ID and one of `ADMIN`, `MANAGER`, or `EMPLOYEE`, and blocks Dashboard access when the profile is missing or invalid.
- Login navigates to Dashboard only after `signInWithPassword` and profile loading both succeed. Logout clears session/profile state and returns to Login.
- Added `tests/auth-state.test.ts`; current result is 13 passed with the cloud integration suite still intentionally skipped unless explicitly enabled.

## Phase 2 — Branch & Employee Management

Status: local implementation is prepared for a separate staging project; Phase 2 is not marked complete. Historical owner-reported deployment evidence refers to `fnb-attendance-dev` (`bxsnyhzcewnzkpcvumlo`), but the current linked project is treated as PRODUCTION. No current production deployment, migration, fixture, password, cleanup, or acceptance write is authorized.

- [x] Read AGENTS.md and all Phase 1 documentation
- [x] Create dedicated Phase 2 branch from stable Phase 1 commit
- [x] Record schema trade-offs in `docs/PHASE2_DESIGN.md`
- [x] Add local branches, employees, and historical branch assignments migration
- [x] Add explicit grants/revokes, RLS policies, coordinate/radius checks, and updated-at triggers
- [x] Add protected directory RPC with server-side `auth.users.email` lookup
- [x] Add server-only `admin-create-employee` Edge Function draft with ADMIN verification and rollback attempt
- [x] Add protected branch/employee UI and validation tests
- [x] Run `supabase db push --dry-run --remote` (one pending migration; no remote changes)
- [x] Run typecheck, lint, and unit/regression tests (46 passed, 8 skipped in the latest local run)
- [x] Isolate Edge Function dependency resolution with function-local `deno.json` and exact Supabase SDK version `2.119.2`
- [x] Generate and verify `supabase/functions/admin-create-employee/deno.lock` from Deno 2.9.8
- [x] Run Deno check with normal and frozen lockfile and `deno lint` for the Edge Function
- [x] Record user-provided Expo Doctor result (20/20 checks passed)
- [x] Record latest owner-run Expo Doctor result (20/20 checks passed; no issues detected)
- [x] Validate and deploy Edge Function (owner-confirmed; remote list reports ACTIVE and verify_jwt true)
- [x] Apply migration remotely after explicit approval (owner-confirmed; 202612010002 synchronized)
- [x] Verify remote dry-run is up to date after deployment (upToDate true; no migrations pending)
- [x] Verify RLS enabled remotely on profiles, branches, employees, and branch_assignments (owner-confirmed SQL Editor evidence)
- [x] Record API upload limitation: deno.json and index.ts listed; deno.lock not listed
- [x] Prepare exact-ID fixture creation, live runner, and confirmed cleanup scripts
- [x] Add single-command Phase 2 automated fixture/test orchestration with metadata-only Git-ignored manifest
- [x] Fix Phase 2 Node-only Jest transform and add pre-creation smoke gate
- [x] Prepare exact-manifest password recovery runner without ADMIN reset or automatic cleanup
- [x] Run baseline live RLS/RBAC branch-isolation tests with existing fixture `EBC7B69D8C1B` (owner-confirmed 5/5)
- [ ] Rerun enhanced live suite with restore/history and non-admin mutation assertions
- [ ] Run Expo Go device tests for ADMIN, MANAGER, and EMPLOYEE flows
- [ ] Run manual duplicate/invalid/inactive/history acceptance cases

## Phase 1 final status correction

Historical checkpoint notes above include intermediate pending states. The final owner-confirmed Phase 1 state is device smoke test 9/9 PASS, live preflight 3/3 PASS, live RLS/RBAC 5/5 PASS, and cleanup of the temporary MANAGER and EMPLOYEE accounts. The ADMIN account was preserved. Phase 1 is recorded at commit `272418dfe96016b4e825460b9b4fb9ca419d1c58`.
- [ ] Complete Phase 2 acceptance and create stable commit

Phase 2 explicitly excludes attendance, check-in/check-out, GPS verification, shift scheduling, face verification, and liveness detection.

## Phase 2 recovery validation fix

The recovery and cleanup scripts now distinguish Supabase query errors, permission denial (`42501`/HTTP authorization errors), missing branches, branch-code mismatch, branch-name mismatch, and manifest mismatch. Branch validation compares the returned markers to the manifest TAG and the exact names generated by the fixture creator. The earlier pre-`202612010003` permission finding is historical: owner-confirmed migration `202612010003` added the least-privilege `service_role` table grants required by the recovery/cleanup paths. No remote write was performed by this review. On PowerShell, clear clipboard content with `Set-Clipboard -Value "CLEARED"`, not a null value.

### Phase 2 deployment evidence (2026-12-01)

- Owner confirmed migration history synchronized: 202611300001, 202612010001, 202612010002.
- Owner confirmed RLS enabled on profiles, branches, employees, and branch_assignments.
- Owner confirmed deployment command: npx supabase functions deploy admin-create-employee --remote=bxsnyhzcewnzkpcvumlo --use-api, with no Docker.
- Read-only CLI verification reports admin-create-employee ACTIVE, verify_jwt true, and import_map true.
- Read-only db push dry-run reports upToDate true and no migrations pending.
- Read-only migration list reports local=remote for 202611300001, 202612010001, and 202612010002.
- Owner-provided tool evidence remains recorded: Deno 2.9.8, frozen-lockfile check/lint PASS, and Expo Doctor 20/20 PASS.
- No remote fixture data was created by this review. No cleanup was run. The primary ADMIN account and .env.local remain unchanged.

## Phase 2 service-role grant correction

- [x] Review Phase 1/Phase 2 grants/revokes and recovery, cleanup, and Edge Function table usage
- [x] Identify least-privilege `service_role` requirements for all four Phase 2 tables
- [x] Add local migration `202612010003_phase2_fix_service_role_grants.sql` without changing applied migrations
- [x] Move recovery readline/raw-mode initialization after early validation and add regression coverage
- [x] Run migration dry-run for `202612010003` and record the result (`dryRun: true`; exactly one pending migration; no remote change)
- [x] Apply `202612010003` remotely after explicit owner confirmation; owner confirmed successful application
- [ ] Re-run recovery/live acceptance after the approved migration

Recovery failed with remote PostgreSQL `42501` on `branches`; Secret Key format validation passed. Fixture tag `EBC7B69D8C1B` and the existing manifest are preserved. No password reset, cleanup, fixture creation, ADMIN change, Edge Function redeploy, or Phase 3 work was performed by this correction.

## Phase 2 Windows credential recovery

- [x] Add exact `PHASE2_ADMIN_PASSWORD` environment input to recovery and automated runner
- [x] Preserve password contents without trimming and report only Auth code/status
- [x] Add regression coverage for environment password input and safe Auth diagnostics

## Phase 2 final acceptance preparation

- [x] Record owner-confirmed baseline cloud result: 5 tests passed, recovery exit code 0, no `UV_HANDLE_CLOSING`
- [x] Preserve prior owner-confirmed Expo Doctor result: 20/20 checks passed
- [ ] Re-run Expo Doctor in the current terminal environment (the latest `npx expo-doctor@latest` attempt produced no output and was interrupted after hanging)
- [x] Record coverage and outstanding acceptance criteria in `docs/PHASE2_ACCEPTANCE.md`
- [x] Add enhanced live assertions for Branch A restoration, assignment history, EMPLOYEE transfer denial, and MANAGER self-promotion denial
- [x] Add local regression guards for duplicate-code indexes, coordinate/radius constraints, inactive filters, and role boundaries
- [ ] Rerun enhanced live suite on the same fixture tag `EBC7B69D8C1B`
- [ ] Complete Expo Go Vietnamese UI checklist for ADMIN, MANAGER, and EMPLOYEE
- [ ] Execute explicit cleanup after all acceptance evidence is recorded
- [ ] Create final acceptance commit

- [x] Prepare unified marker-bound business acceptance runner with per-step database verification
- [x] Prepare separate exact-marker cleanup for supplementary acceptance data
- [x] Prepare SecureString-based temporary fixture password provisioning for Expo Go
- [x] Fix business runner environment aliases, missing-variable diagnostics, and unified SecureString wrapper
- [x] Add read-only network/credential preflight with safe failure classification

## Phase 2 finalization: employee update RPC integration (2026-12-01)

- [x] Restore `202612010005_phase2_employee_update_rpc.sql` exactly from the recorded session source; the local hash matches the recovered source.
- [x] Connect `src/phase2/service.ts` `updateEmployee` to `admin_update_employee_record`.
- [x] Pass `full_name`, `phone`, `employment_type`, `start_date`, and `is_active` from the employee detail screen.
- [x] Add local CRUD and migration contract coverage for ADMIN update, deactivation, authorization, and profiles/employees transaction order.
- [x] `npm run typecheck`: PASS.
- [x] `npm run lint`: PASS.
- [x] `npm test -- --runInBand`: PASS — 9 suites, 55 tests passed; 8 tests skipped.
- [x] `git diff --check`: PASS.
- [ ] Apply migration 005 to a verified non-Production environment; no remote write was performed.
- [ ] Run live ADMIN update/deactivation and non-ADMIN denial tests.
- [ ] Complete Expo Go UI acceptance for all three roles.
- [ ] Record final cleanup evidence and create an acceptance commit only after owner approval.

Phase 2 remains pending final live/device evidence. Attendance GPS remains a later phase and is not implemented in this work.

## Phase 2 UI completion pass (2026-12-02)

- [x] Branch detail now edits address, latitude, longitude, attendance radius, and active state with client-side validation.
- [x] Employee directory now supports search, MANAGER role filtering, and active/inactive filtering.
- [x] Branch deactivation/reactivation and employee deactivation/reactivation require confirmation and preserve data.
- [x] Employee branch reassignment requires confirmation and uses the existing assignment RPC.
- [x] Branch and employee detail screens show query/not-found errors instead of an indefinite loading state.
- [x] Local typecheck, lint, Jest, and diff checks pass after the UI changes.
- [ ] Owner-run Expo Go CRUD acceptance for ADMIN, MANAGER, and EMPLOYEE.
- [ ] Live verification of migrations 004 and 005 against the approved target.

## Phase 2 UI redesign and navigation fix (2026-12-02)

- [x] Add dedicated `app/employees/styles.ts` and `app/branches/styles.ts` style modules.
- [x] Replace management list links with real `Pressable` handlers and verified Expo Router targets.
- [x] Redesign employee cards, role/status filters, search, empty/loading/error states, and add-account actions.
- [x] Redesign branch cards with GPS/radius metadata, edit, deactivate/reactivate, confirmation dialogs, and add-branch action.
- [x] Add keyboard-aware scroll forms for employee and branch creation.
- [x] Remove plain-text dashboard navigation actions in favor of accessible buttons.
- [x] Add local UI action and branch location regression contracts; Jest result: 11 suites passed, 61 tests passed, 8 skipped.
- [x] TypeScript, ESLint, and `git diff --check` pass.
- [ ] Expo Go visual and touch acceptance remains owner-run; no UI acceptance is claimed here.

## Branch location and Wi-Fi configuration preparation (2026-12-02)

- [x] Add local migration `202612020001_phase2_branch_location_network_config.sql` for nullable public IPv4 and verification configuration.
- [x] Add public IPv4 validation excluding private, loopback, link-local, reserved, multicast, and carrier-grade NAT ranges.
- [x] Add authenticated ADMIN-only Geoapify proxy draft with Vietnam country filter and Vietnamese language preference.
- [x] Add debounced address autocomplete, direct address/coordinate fill, Geoapify/OpenStreetMap attribution, and Google Maps link.
- [x] Add current public IPv4 detection through a read-only external lookup; document that it is not device/Wi-Fi proof.
- [x] Move branch/employee screen styles out of `app/` into `src/styles/`.
- [ ] Configure Geoapify server secret and deploy proxy after explicit approval.
- [ ] Apply migration after explicit approval.
- [ ] Run live Geoapify, IPv4, and Expo Go acceptance.
## Phase 2 final owner acceptance and freeze

Status: COMPLETE BY OWNER ACCEPTANCE; implementation is frozen pending the owner’s Git checkpoint. No Phase 3 work is started.

- [x] Web/iPhone branch map checklist: 12/12 PASS
- [x] Public IPv4 configuration on Web and iPhone
- [x] Web current-IP action with UNKNOWN browser network state
- [x] Save and reopen branch IP configuration
- [x] Native Wi-Fi detection and 4G/5G rejection
- [x] IP-verification checkbox interaction

Android was not physically accepted. Public IPv4 is not absolute Wi-Fi identity proof, and the in-memory tile limiter is not a whole-system quota guarantee. GPS attendance verification, trusted Wi-Fi/source-IP checks, Face Verification 1:1, and Liveness Detection remain Phase 4 scope.
## Phase 3A — Database, Security & Scheduling Engine

**COMPLETED / ACCEPTED** by the owner on `fnb-attendance-dev` (`bxsnyhzcewnzkpcvumlo`), branch `phase3/shift-scheduling`. Stable Phase 2 checkpoint is `9100cba`.

- [x] Applied `202612020002_phase3_shift_scheduling.sql`. Local and remote migrations are synchronized (8/8).
- [x] Verified 12/12 database constraints and RLS enabled on 6/6 tables.
- [x] TypeScript, ESLint and Git diff check passed. Local Jest recorded 70 PASS and 18 SKIPPED.
- [x] Live integration recorded 10/10 PASS in 51.713 seconds. The owner verified successful cleanup for fixture `P3A-23A4001838C1`.

Parallel live tests passed. Exhaustive coverage of controlled multi-session lock-wait interleavings remains outside acceptance. Privileged maintenance outside RPCs lies outside the locking guarantee. [Phase 3A acceptance evidence](PHASE3_ACCEPTANCE.md)

## Phase 3B

**COMPLETED / ACCEPTED** for the tested MVP scope on branch `phase3/shift-scheduling`, using `fnb-attendance-dev` (`bxsnyhzcewnzkpcvumlo`). Stable Phase 3A checkpoint is `9e30081`.

- Scope includes protected `/shifts` and `/schedules` routes, ADMIN/MANAGER management, desktop weekly and mobile daily layouts, single and atomic bulk scheduling, snapshot preservation, edit/cancel, validity warnings, Vietnamese error messages, and the Vietnam business timezone.
- **Owner runtime acceptance** passed 15/15 checks, including Desktop Web and iPhone schedules, scheduling and rollback flows, authorization, and Phase 1/2 regressions.
- **Automated verification** passed TypeScript, ESLint and Git diff check. Jest recorded 84 PASS, 18 SKIPPED and 0 FAIL, including two regression cases for the React Native Web empty-string rendering fix. The implementation report recorded Expo Doctor 20/20 PASS and successful Web export.
- Android runtime is **NOT TESTED**. The refined narrow Web layout was subsequently accepted during Phase 3C. Historical employee names outside MANAGER scope may fall back to UUIDs. Phase 3A concurrency limitations still apply. [Phase 3B acceptance evidence](PHASE3_ACCEPTANCE.md#phase-3b-owner-runtime-acceptance)

## Phase 3C

**COMPLETED / ACCEPTED** for Phase 3C and the scoped Phase 3B mobile refinement. Phase 3B checkpoint is `d51032f`.

- Added `/my-schedule` with seven Vietnam work-date cards, ISO week navigation, historical and cancelled snapshots, and read-only details. EMPLOYEE and MANAGER have personal Dashboard summaries for today's intersecting intervals, current and next shifts, and available warnings.
- Mobile branch scheduling now has compact date controls, shift and employee modes, snapshot/interval grouping, active-empty templates and prefilled assignment with current-template confirmation. Desktop Web retains its weekly employee table and scheduling actions.
- **Owner runtime acceptance** recorded 35/35 PASS across management mobile UI (10/10), personal schedules (10/10), Dashboard and security (8/8), and platforms and regressions (7/7). Expo Go iPhone, Desktop Web and narrow Web passed. Android remains **NOT TESTED**.
- **Automated verification** passed TypeScript, ESLint and Git diff check. Jest recorded 101 PASS, 18 SKIPPED and 0 FAIL across 18 passed and 4 skipped suites. Offline Web export succeeded with 919 modules. Expo Doctor remains 19/20 due to Expo and Expo Router patch-version recommendations.
- MANAGER personal history remains subject to existing branch RLS, and historical directory labels may fall back to UUIDs. Phase 3A parallel tests passed with incomplete controlled lock-wait coverage. Privileged maintenance outside RPCs is outside the locking guarantee. The create RPC lacks atomic template-version verification. Client-side checks mitigate the race, which must be resolved before production release. Cleanup of owner-created Phase 3B and Phase 3C data has not been independently verified. [Phase 3C acceptance evidence](PHASE3_ACCEPTANCE.md#phase-3c-owner-runtime-acceptance)

## Phase 3 overall

**COMPLETED / ACCEPTED FOR TESTED MVP SCOPE** on `phase3/shift-scheduling` with fnb-attendance-dev (`bxsnyhzcewnzkpcvumlo`) and 8/8 synchronized migrations.

## Phase 4 — Attendance

Phase 4A database work is implemented locally. Real attendance remains disabled.

## Phase 4A · Attendance database and security

**IMPLEMENTED / MIGRATED / PARTIALLY VERIFIED** on `phase4/attendance` from `c9b9137`.

- Owner confirmed dry-run and application PASS, migration synchronization 9/9, repeated push up to date, and catalog verification 9/9. No remote changes were made during live test preparation.
- One migration adds attendance sessions, policy versions, requests, challenges, evidence, audit, server-only RPCs and a Phase 3 schedule mutation guard. Applied migrations were preserved.
- Local TypeScript, lint and Jest gates passed. Jest recorded 115 PASS, 33 SKIPPED and 0 FAIL. The native behavioral harness remains NOT RUN.
- Independent review added policy attribution, challenge lifecycle handling, manager self audit and a local two-session concurrency runner. PostgreSQL execution remains pending.
- Round 2 hardened the native fixture guards, expanded the concurrency harness to 18 cases and added native PostgreSQL 15 instructions. Database execution is still pending.
- The verifier allowlist is deliberately empty. Trusted IPv4 ingress and biometric provider/privacy approval remain prerequisites. No remote migration, cron, fixture write or deployment was performed.
- [Design and exact API contract](PHASE4_DESIGN.md) · [Acceptance status and test procedure](PHASE4_ACCEPTANCE.md)

- Owner live negative-path ACL and authentication preflight completed with 8/8 PASS and exit code 0. Supabase SQL Editor showed success with no rows or displayed SQL error for the rollback-only probe, with ROLLBACK preserved. The success NOTICE was not visible. Scoped post-rollback counts were zero across 9/9 checks. Independent assertions and trigger/external-side-effect review remain pending.
- Eligible for a development checkpoint. Existing Supabase development remains the target. Positive-path RLS, successful state transitions, controlled concurrency, idempotency/replay, forced-error rollback, exact boundaries, full behavioral regression and real verification remain activation gates. Phase 4B may proceed separately. Real attendance remains disabled.

## Phase 4B · GPS foundation and ingress diagnostics

- 4B.1 design review completed at `af4bf0b` on `phase4/attendance`. Verdict **APPROVE WITH CHANGES** for the isolated GPS/probe scope.
- 4B.2 **IMPLEMENTED / LOCALLY VERIFIED**. Added `expo-location` `~58.0.24` (resolved `58.0.24`), foreground GPS acquisition, pure policy and geofence utilities, advisory network status, and the isolated ADMIN diagnostic probe.
- Independent source review corrections F4B.2-01–06 are implemented locally. GPS cancellation now starts with the operation, non-interactive checks are bounded, and the probe ties authorization quota checks to the admitting window. Added regression tests and verified the Vietnamese strings are UTF-8. TypeScript and ESLint passed, Jest recorded 144 PASS and 33 SKIPPED, and Deno check/lint and 11 probe tests passed. Device GPS runtime verification remains pending.
- 4B.3 **COMPLETED WITH DOCUMENTED LIMITATIONS**. Owner runtime evidence recorded. B4 authorization **5/5**. B5 **EXECUTED / PARTIALLY VERIFIED**, including HTTP 200 with matching IPv4 on Web and iPhone Expo Go. B5.3 remains partial with original script exit 1; hosted IPv6 is blocked; B5.9 observed a runtime 429. [Runtime evidence](PHASE4_ACCEPTANCE.md#phase-4b3-b4b5-runtime-evidence)
- B6 **PUBLIC_IPV4_TRUST_NOT_ESTABLISHED**. `CF-Connecting-IP` remains the primary candidate. No fallback or verifier activation. Real attendance remains disabled. Phase 4A remains **IMPLEMENTED / MIGRATED / PARTIALLY VERIFIED** with all nine migrations and outstanding gates retained.
- B7.1 **LOCAL CLEANUP COMPLETE**. Removed the temporary client harness and active probe source/config registration. Verified six original-byte files in the review archive. Typecheck, lint and offline Web export passed. The exported bundle has no diagnostic route or probe references. Current Jest regression is **144 PASS / 33 SKIPPED / 0 FAIL**. The earlier **152 PASS** run included the eight harness tests. B7.2 **REMOTE CLEANUP COMPLETE** per the owner, with HTTP 404 and retirement test exit code 0. B7.3 **WEB REGRESSION COMPLETE** per the owner, 8/8 PASS. [Cleanup and verification](PHASE4_ACCEPTANCE.md#phase-4b3-b7-cleanup-and-verification)
- [Contracts and future migration requirements](PHASE4_DESIGN.md#phase-4b1-review-and-phase-4b2-local-foundation) · [Runtime diagnostic plan](PHASE4_ACCEPTANCE.md#phase-4b2-local-verification-and-future-diagnostic-procedure)
- Phase 4B.4 is ready for design review. IPv4 verifier activation remains blocked and real attendance remains disabled.

### Phase 4B.4B · Disabled database security boundary

- **Phase 4B.4B: IMPLEMENTED LOCALLY / SOURCE REVIEWED / RUNTIME ACCEPTANCE PENDING.** Independent R3 review recorded **NEW-01–03: SOURCE CORRECTIONS ACCEPTED.** **OWN-01–03: SOURCE CORRECTIONS ACCEPTED.** **OWN-04: OPEN.** **HCV: COMPLETED WITH DOCUMENTED LIMITATIONS.** **Migration deployment: NOT AUTHORIZED.**
- Static assertions passed locally and executable harness sources are prepared. Native fixture preparation, SQL execution, isolated PostgreSQL 17 rehearsal, forced rollback, concurrency and revised hosted preflight are **NOT RUN**. The actual migration principal and hosted role creation, ownership transfer and temporary-access cleanup remain unverified. Maintenance interruption approval and separate deployment authorization remain pending.
- One append-only migration proposes revoking and dropping the legacy submission RPC, restricting overdue maintenance, adding context and protocol versions, and enforcing hard-disabled control and verifier state. The original nine migrations and historical tests remain intact.
- No operational evidence writer or activation path. `PUBLIC_IPV4_TRUST_NOT_ESTABLISHED`. IPv4 verifier remains blocked and real attendance remains disabled.
- Isolated SQL execution and the hosted principal, dependency, ownership, and ACL preflight remain pending. [Boundary verification and gates](PHASE4_ACCEPTANCE.md#phase-4b4b-disabled-boundary-verification)
- 4B.4B.2-R adds effective ACL checks on all nine attendance tables, cross-schema signature checks, a hosted read-only inventory, and native tests for ACL drift and rejected calls. Hosted ownership verification and all SQL execution remain pending. [Ownership and callable-path review](PHASE4_ACCEPTANCE.md#ownership-and-callable-path-review-procedure)
- F02-R2, F04-R2, and F05-R2 complete the local catalog checks, prepare the missing native security cases, and extend the read-only preflight with rewrite and lock observations. Hosted ownership, isolated SQL execution, and deployment approval remain pending. [Round 2 follow-up](PHASE4_ACCEPTANCE.md#independent-review-round-2-follow-up)
- 4B.4B.3-R implements the narrow trusted-administrator ownership exception in the local, unapplied tenth migration. Guarded PostgreSQL 15 retains zero memberships. PostgreSQL 17 requires one verified bootstrap ADMIN-only grant and removes the separate temporary creator grant. Owner consumer confirmation is 5/5 with no known active caller. Actual CLI identity, hosted ownership behavior, isolated SQL tests and maintenance interruption approval remain pending. [Owner evidence and execution gates](PHASE4_ACCEPTANCE.md#hosted-ownership-revision-evidence)
- 4B.4B.3-R2 implements OWN-01 through OWN-03 locally. **HCV COMPLETED WITH DOCUMENTED LIMITATIONS.** The owner confirmed bootstrap and grantor identity, 9/9 exact migration metadata pairs, and 8/8 Phase 3 EXECUTE results. Linked read-only CLI returned the Management API role. OWN-04, actual migration identity, hosted ownership transfer, native execution, rollback, concurrency and maintenance interruption approval remain open. [HCV evidence](PHASE4_ACCEPTANCE.md#hosted-ownership-revision-evidence)
- 4B.4B.3-R3 records **HCV.4.3 8/8 PASS** from owner-observed SQL Editor evidence. Full CLI login attributes and exact direct membership were verified at observation time. **HCV COMPLETED WITH DOCUMENTED LIMITATIONS.** The actual migration connection remains **UNVERIFIED**. NEW-01 makes fixture bindings explicit, NEW-02 adds guarded PostgreSQL 17 preparation and prerequisite assertions, and NEW-03 adds explicit preflight role coverage. The tenth migration remains at the R2 source. Typecheck and lint passed and Jest recorded **161 PASS, 33 SKIPPED, 0 FAIL**. Native preparation, SQL, forced rollback, concurrency, isolated PG17 rehearsal and revised hosted preflight are **NOT RUN**. **PUBLIC_IPV4_TRUST_NOT_ESTABLISHED.** IPv4 verifier activation remains blocked and real attendance remains disabled. GPS, PUBLIC_IPV4, FACE_1_TO_1 and LIVENESS remain mandatory. [R3 fixture review](PHASE4_ACCEPTANCE.md#phase-4b4b3-r3-fixture-review)

## Graduation MVP, UI/UX Refresh & Group 1 Maintenance (2026-12-10)

- **Repository feature scope on `main`:** Includes Phases 1–5 and Phase 6 MVP workflows across 26 SQL migrations (`202611300001` through `202612100001`): branch/department/employee management, shift templates & weekly/mobile scheduling, face enrollment & 5-pose attendance verification (`ai-service/`), 8 shift request forms with same-department peer confirmation, supplemental attendance requests, weekly attendance grid, monthly timesheet closing with versioned snapshots and 3-sheet `.xlsx` export, internal newsfeed, and local/Cron shift & checkout reminders.
- **Android Expo Go runtime fix:** Updated `src/notifications/platform.native.ts` to check `isRunningInExpoGo()` in addition to `Constants.executionEnvironment === ExecutionEnvironment.StoreClient` before calling `Notifications.addPushTokenListener` or `getExpoPushTokenAsync`, resolving the Android Expo Go SDK 58 startup crash (`tests/notification-platform-native.test.ts` added).
- **Unified Design System (`ui-ux-pro-max-skill`):** Applied Operational Teal (`#0F766E`) + Deep Pine Teal (`#0F4C46`) + Warm F&B Terracotta (`#C24E1A`) + Warm-Neutral palette across Web and Mobile (`src/styles/theme.ts`, `docs/DESIGN_SYSTEM.md`), migrated all style modules and inline color props to semantic tokens, and refreshed Login, AppShell, Dashboard Check-in/Check-out cards, and press/focus states.
- **Group 1 test & documentation fixes:** Updated `tests/phase4c.contract.test.ts` (current migration list), `tests/phase4b4b.migration.test.ts` (CRLF-safe attribute trimming), and `tests/phase3b-schedule-form-render.test.ts` (complete React Native `Platform`/`ScrollView`/`StyleSheet` mocks). Updated `docs/USER_GUIDE_VI.md` and `docs/PROJECT_DEMO_RUNBOOK.md` with the current feature guide and Android physical-device checklist (`A1`–`A16` pending owner/collaborator execution on a real Android phone).
