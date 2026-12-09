# Supabase development workflow

The app uses the existing `.env.local` values `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY`. Do not replace them.

Install the Supabase CLI using the official Windows installation method, then authenticate and link the cloud development project:

```powershell
supabase login
supabase link --project-ref <PROJECT_REF>
supabase db push
```

`<PROJECT_REF>` is the project reference from the Supabase dashboard URL, not necessarily the display name `fnb-attendance-dev`. Review the migration before pushing. No table needs to be created manually.

To bootstrap the first administrator, run the script from a secure server/admin terminal. The service role key must never be placed in `.env.local` or bundled into Expo:

```powershell
$env:SUPABASE_URL = '<your Supabase URL>'
$env:SUPABASE_SERVICE_ROLE_KEY = '<secret/service-role key, temporary terminal variable only>'
$env:ADMIN_EMAIL = '<admin email>'
$env:ADMIN_PASSWORD = '<strong temporary password>'
$env:ADMIN_FULL_NAME = 'System Administrator'
node scripts/bootstrap-admin.mjs
```

The script creates or resolves the user, upserts the matching `profiles` row, then verifies that the profile role is `ADMIN`. It prints no password, key, or token. If the migration has not been applied, it will fail because `public.profiles` does not exist.

Afterwards remove the variables from the terminal session:

```powershell
Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY, Env:ADMIN_PASSWORD, Env:ADMIN_EMAIL, Env:ADMIN_FULL_NAME
```

## First Admin: exact PowerShell flow

Run this only in the project terminal. It keeps the service key and password in temporary process environment variables; neither is written to `.env.local` or source code.

```powershell
$env:SUPABASE_URL = ((Get-Content .env.local | Where-Object { $_ -match '^EXPO_PUBLIC_SUPABASE_URL=' }) -replace '^EXPO_PUBLIC_SUPABASE_URL=', '').Trim()
$serviceKeySecure = Read-Host 'Paste Supabase Secret key (temporary only)' -AsSecureString
$serviceKeyPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($serviceKeySecure)
$env:SUPABASE_SERVICE_ROLE_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($serviceKeyPtr)
$env:ADMIN_EMAIL = Read-Host 'Admin email'
$adminPasswordSecure = Read-Host 'Admin password' -AsSecureString
$adminPasswordPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($adminPasswordSecure)
$env:ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($adminPasswordPtr)
$env:ADMIN_FULL_NAME = Read-Host 'Admin full name'
node scripts/bootstrap-admin.mjs
```

The command must end with `Admin bootstrap and profile verification completed.` It prints no email, password, key, or token. Then clear all temporary variables:

```powershell
Remove-Variable serviceKeySecure, serviceKeyPtr, adminPasswordSecure, adminPasswordPtr -ErrorAction SilentlyContinue
Remove-Item Env:SUPABASE_URL, Env:SUPABASE_SERVICE_ROLE_KEY, Env:ADMIN_EMAIL, Env:ADMIN_PASSWORD, Env:ADMIN_FULL_NAME -ErrorAction SilentlyContinue
```

In the Supabase Dashboard, open `Settings > API Keys` and copy a server-only Secret key (`sb_secret_...`). If the project only exposes the legacy `service_role` key, it can be used temporarily in the same variable. Never use `EXPO_PUBLIC_SUPABASE_KEY` as `SUPABASE_SERVICE_ROLE_KEY`. The former is safe for the mobile client; the latter is server-only.

The migration enables RLS on `profiles`, grants only the required authenticated access, revokes anonymous access, and protects role checks with a `security definer` helper.

The follow-up migration `202612010001_phase1_fix_service_role_grants.sql` grants `service_role` only `SELECT`, `INSERT`, and `UPDATE` on `public.profiles`. These are the privileges required by `scripts/bootstrap-admin.mjs`; it does not change RLS policies or grant anything to `anon` or `authenticated`.

The bootstrap script first resolves the requested Authentication user by a case-insensitive exact email match across all user pages. If it exists, it never calls `createUser`, never changes the password, and requires both `ADMIN_EXISTING_USER_ID=<exact UID>` and `ADMIN_CONFIRM_EXISTING_USER=YES` before updating only that user's matching `profiles` row to `ADMIN`. If no exact user exists, it creates one; a concurrent `email_exists` response is resolved through the same exact-user and explicit-confirmation path. It refuses multiple matches and never selects an arbitrary user or deletes/replaces an existing account.

To reset the existing Admin password without changing its UID, email, role, or profile, use `scripts/reset-admin-password.mjs` from a trusted terminal. It verifies the fixed account identity and `ADMIN` profile, reads the new password interactively without echoing it, requires two matching entries of at least 12 characters, and requires the exact confirmation phrase before calling `updateUserById()`. Do not place the service key in mobile code or commit it; provide the server-only variables through a temporary terminal environment and clear them afterwards. The script does not run migrations or create/delete users.

For an existing account, set the UID only after verifying it in the Supabase Authentication dashboard or with a trusted admin query. The confirmation variables are temporary terminal variables, not `.env.local` values:

```powershell
$env:ADMIN_EXISTING_USER_ID = '<verified existing user UUID>'
$env:ADMIN_CONFIRM_EXISTING_USER = 'YES'
node scripts/bootstrap-admin.mjs
Remove-Item Env:ADMIN_EXISTING_USER_ID, Env:ADMIN_CONFIRM_EXISTING_USER -ErrorAction SilentlyContinue
```

Do not provide `ADMIN_PASSWORD` in chat. For an existing account, `ADMIN_PASSWORD` is not required because the bootstrap script does not change that password. For a new account, enter a temporary password locally with at least 12 characters. Replace an existing user's password separately through a secure account-recovery/admin process only if needed.

## Expo Go smoke test

After the migration and Admin bootstrap are confirmed:

```powershell
npm install
npx expo start
```

Scan the QR code with Expo Go on the same network, or press `w` for the web preview. Sign in with the Admin credentials created through the secure bootstrap flow. The app should route from `/login` to `/dashboard` and display `Quyền: ADMIN`. Do not put those credentials in source code or `.env.local`.

For `MANAGER` and `EMPLOYEE`, create users through the Supabase dashboard or a secure admin process, set their `profiles.role`, then sign in separately. Phase 1 verifies session routing and role display only; business permissions remain protected by RLS and are expanded in a later phase.

## Authentication integration test

The integration test is opt-in and must use a dedicated non-production account. It is not considered PASS when the regular test command reports it as skipped. The test verifies sign-in, session recovery, the matching profile role, and sign-out with the publishable key only.

Use a dedicated test user (not a production credential). The test uses only the public key, verifies password sign-in, session retrieval, `profiles.role = ADMIN`, and sign-out:

```powershell
$env:RUN_SUPABASE_INTEGRATION_TESTS = '1'
$env:AUTH_TEST_EMAIL = Read-Host 'Test Admin email'
$testPasswordSecure = Read-Host 'Test Admin password' -AsSecureString
$testPasswordPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($testPasswordSecure)
$env:AUTH_TEST_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($testPasswordPtr)
npm run test:integration
Remove-Variable testPasswordSecure, testPasswordPtr -ErrorAction SilentlyContinue
Remove-Item Env:RUN_SUPABASE_INTEGRATION_TESTS, Env:AUTH_TEST_EMAIL, Env:AUTH_TEST_PASSWORD -ErrorAction SilentlyContinue
```

The regular `npm test` runs deterministic RBAC tests and reports this cloud integration suite as skipped until explicitly enabled. It does not use `--passWithNoTests`.

## Live Phase 1 RLS/RBAC test users

Creating test users is a destructive external action and is never automatic. After explicit approval, use a trusted PowerShell terminal with a temporary server-only `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, then run:

```powershell
node scripts/create-phase1-test-users.mjs
```

The script asks for two different emails, reads both passwords without echoing them, requires passwords of at least 12 characters, and creates only after the exact confirmation `CREATE PHASE1 TEST USERS`. It refuses to overwrite existing accounts. Record the returned UIDs locally for cleanup; do not send passwords or keys in chat.

Run the single interactive runner below. It asks for the three role credentials with passwords hidden, passes them only to the child Jest process, and uses the publishable key only; never use the service role key for this command:

```powershell
node --env-file=.env.local scripts/run-phase1-rls-test.mjs
```

The runner does not create or delete users. It requires the dedicated accounts to have been created first by `scripts/create-phase1-test-users.mjs`.

The test checks own/other profile reads, allowed `full_name` updates, denied cross-user updates, denied role elevation, unauthenticated access, real sessions, and logout. It restores temporary names and verifies roles after mutation attempts. Clear all temporary variables immediately after the test.

To delete only the two test accounts, set their recorded UIDs and obtain confirmation immediately before running:

```powershell
$env:PHASE1_TEST_MANAGER_UID = '<manager test UID>'
$env:PHASE1_TEST_EMPLOYEE_UID = '<employee test UID>'
node scripts/cleanup-phase1-test-users.mjs
Remove-Item Env:PHASE1_TEST_MANAGER_UID, Env:PHASE1_TEST_EMPLOYEE_UID -ErrorAction SilentlyContinue
```

The cleanup script requires the exact confirmation `DELETE PHASE1 TEST USERS`; it does not touch the Admin account.

The owner confirmed the live three-role preflight and all five RLS/RBAC tests passed, including anonymous `42501` denial and post-write integrity checks. The two temporary test users are not deleted automatically; cleanup remains a separate destructive step requiring explicit confirmation.

## Reset EMPLOYEE password safely

For the existing EMPLOYEE account only, [reset-employee-password.mjs](../scripts/reset-employee-password.mjs) verifies the fixed UID, exact email, confirmed-email state, and `profiles.role = EMPLOYEE` before calling `updateUserById()`. It never changes UID, email, role, or profile, and requires the exact confirmation `RESET EMPLOYEE PASSWORD`.

Run locally in PowerShell. Do not paste the service key into chat or source files:

```powershell
$env:SUPABASE_URL = Read-Host 'Supabase URL'
$serviceKeySecure = Read-Host 'Temporary Supabase service key' -AsSecureString
$serviceKeyPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($serviceKeySecure)
$env:SUPABASE_SERVICE_ROLE_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($serviceKeyPtr)
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($serviceKeyPtr)

node scripts/reset-employee-password.mjs

Remove-Variable serviceKeySecure -ErrorAction SilentlyContinue
Remove-Item Env:SUPABASE_URL, Env:SUPABASE_SERVICE_ROLE_KEY -ErrorAction SilentlyContinue
```

Enter the new EMPLOYEE password twice at hidden prompts. The script changes nothing unless the password is at least 12 characters and the exact confirmation phrase is entered. Do not run this script with mobile `EXPO_PUBLIC_SUPABASE_KEY`; it requires the temporary server-only service key locally and never forwards it to the mobile app.

### Windows live-runner preflight

The RLS runner first performs a native Node `fetch` check against Supabase Auth, then signs in each supplied role sequentially and verifies that the session user ID matches its `profiles.id` and expected role. It stops before Jest when a credential, network, UID, or role check fails. It reports only statuses and key length; passwords, tokens, and keys are never logged.

Live tests use [jest.integration.config.js](../jest.integration.config.js), whose environment is plain Node and which does not load the `jest-expo` preset. This prevents Expo/React Native fetch shims from affecting Supabase Auth's `Response.json()` handling. The normal unit-test configuration remains unchanged.

Run from a real PowerShell terminal:

```powershell
node --env-file=.env.local scripts/run-phase1-rls-test.mjs
```

Enter the three emails at the prompts and paste each password only into its hidden prompt. The runner passes credentials only through the child process environment and launches Jest through `process.execPath`, so it does not depend on `npm.cmd` or `npx.cmd`.

If Windows terminal paste/input still behaves unexpectedly, use temporary process-environment variables instead. This avoids raw console input entirely; the commands below never print the passwords:

```powershell
$env:RLS_ADMIN_EMAIL = 'admin@gmail.com'
$env:RLS_MANAGER_EMAIL = Read-Host 'MANAGER test email'
$env:RLS_EMPLOYEE_EMAIL = Read-Host 'EMPLOYEE test email'
$adminPasswordSecure = Read-Host 'ADMIN test password' -AsSecureString
$managerPasswordSecure = Read-Host 'MANAGER test password' -AsSecureString
$employeePasswordSecure = Read-Host 'EMPLOYEE test password' -AsSecureString
$adminPasswordPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($adminPasswordSecure)
$managerPasswordPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($managerPasswordSecure)
$employeePasswordPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($employeePasswordSecure)
$env:RLS_ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($adminPasswordPtr)
$env:RLS_MANAGER_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($managerPasswordPtr)
$env:RLS_EMPLOYEE_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($employeePasswordPtr)
node --env-file=.env.local scripts/run-phase1-rls-test.mjs
Remove-Variable adminPasswordSecure, managerPasswordSecure, employeePasswordSecure -ErrorAction SilentlyContinue
Remove-Variable adminPasswordPtr, managerPasswordPtr, employeePasswordPtr -ErrorAction SilentlyContinue
Remove-Item Env:RLS_ADMIN_EMAIL, Env:RLS_ADMIN_PASSWORD, Env:RLS_MANAGER_EMAIL, Env:RLS_MANAGER_PASSWORD, Env:RLS_EMPLOYEE_EMAIL, Env:RLS_EMPLOYEE_PASSWORD -ErrorAction SilentlyContinue
```

The runner requires either all six `RLS_*` variables or none. The preflight reports the Supabase Auth error code and HTTP status only; it never prints a password, token, or key.

## Phase 2 local migration and backend workflow

Phase 2 adds `branches`, `employees`, `branch_assignments`, and the protected `list_employee_directory` RPC in migration `202612010002_phase2_branch_employee_management.sql`. The migration keeps email in `auth.users`, names/roles in `profiles`, and business metadata in `employees`; it does not alter either Phase 1 migration.

Review and dry-run the local migration:

```powershell
npx supabase db push --dry-run --remote
```

The dry-run is expected to report the Phase 2 migration as pending. Do not run `supabase db push` until explicit approval is given. The current dry-run was completed successfully and no remote migration was applied.

Creation of MANAGER/EMPLOYEE Auth users is drafted in `supabase/functions/admin-create-employee/index.ts`. It requires a bearer session, verifies the caller's `ADMIN` profile, validates input, uses the server-only service key, and attempts rollback if business-row setup fails. It has not been deployed or invoked remotely. Never put its service key in the Expo app.

## Admin integration test and device acceptance

Run the integration test with the already bootstrapped Admin account from a local PowerShell terminal. Enter the password only at the secure prompt; do not paste it into chat, source code, `.env.local`, or command history.

```powershell
$env:RUN_SUPABASE_INTEGRATION_TESTS = '1'
$env:AUTH_TEST_EMAIL = Read-Host 'Admin email'
$testPasswordSecure = Read-Host 'Admin password' -AsSecureString
$testPasswordPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($testPasswordSecure)
$env:AUTH_TEST_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($testPasswordPtr)
npm run test:integration
Remove-Variable testPasswordSecure, testPasswordPtr -ErrorAction SilentlyContinue
Remove-Item Env:RUN_SUPABASE_INTEGRATION_TESTS, Env:AUTH_TEST_EMAIL, Env:AUTH_TEST_PASSWORD -ErrorAction SilentlyContinue
```

The test verifies password sign-in, returned session, `profiles.role = ADMIN`, session retrieval, and sign-out. It does not create, delete, or change the Admin account.

For a physical device, install an Expo Go release that supports SDK 58, connect the phone and development computer to the same network, then run:

```powershell
npx expo start
```

Scan the QR code. If Expo Go reports an SDK mismatch or a native-module limitation, use an Android/iOS Development Build for this SDK instead of changing the app's Expo version. Acceptance flow: Login with Admin → confirm Dashboard and `Quyền: ADMIN` → tap `Đăng xuất` → confirm Login → sign in again → background/close and reopen the app → confirm the persisted session returns to Dashboard. Never put a service/Secret key in the app; the mobile client must continue using only `EXPO_PUBLIC_SUPABASE_KEY`.

## Manual RLS/RBAC acceptance matrix

This matrix is a manual/cloud acceptance item. Do not mark it complete based only on local unit tests; execute each row with separate authenticated users and record the observed result.

Use separate existing test users for `ADMIN`, `MANAGER`, and `EMPLOYEE`; do not change the Admin account's password. Run each check through the signed-in app/public-key client or Supabase API with that user's session:

| Check | ADMIN | MANAGER | EMPLOYEE |
| --- | --- | --- | --- |
| Read own `profiles` row | Allow | Allow | Allow |
| Read another user's profile | Allow | Deny/no row | Deny/no row |
| Update own `full_name` | Allow | Allow | Allow |
| Update own `role` to `ADMIN` | Deny | Deny | Deny |
| Update another user's profile/role | Deny from client grants | Deny | Deny |

The last two rows are important: `authenticated` has no `role` column update grant, and role elevation is not exposed to the mobile client. A direct client attempt to set `role = 'ADMIN'` must fail; an attempt to read another user's profile must return no accessible row or a permission error. Do not use the service role key for these client-side checks because it intentionally bypasses RLS. The service role is reserved for the server-side bootstrap script.

## First commit preparation

Before the first commit, review `git status --short`, confirm `.env.local` is ignored, and stage only source, migrations, tests, and documentation. Do not stage `.env.local`, `node_modules`, `supabase/.temp`, or generated build output. The project is ready for a first commit after the manual integration/device/RLS checks above; no commit is created automatically by this workflow.

## Phase 2 service-role grant correction

The follow-up migration `202612010003_phase2_fix_service_role_grants.sql` grants `service_role` only `SELECT, INSERT, UPDATE` on `profiles`, `SELECT, DELETE` on `branches`, `SELECT` on `employees`, and `SELECT, DELETE` on `branch_assignments`. These match the reviewed recovery, cleanup, bootstrap, and Edge Function calls. It does not grant `ALL`, does not grant `anon` or `authenticated`, and does not modify RLS policies. The observed recovery failure was PostgreSQL `42501` while reading `branches`; Secret Key format validation passed. The owner subsequently confirmed that this migration was applied successfully.

Run only this read-only check after reviewing the SQL:

```powershell
npx supabase db push --dry-run --remote=bxsnyhzcewnzkpcvumlo
```

Result before approval on 2026-12-01: PASS, `dryRun: true`, and the CLI reported exactly one pending migration, `202612010003_phase2_fix_service_role_grants.sql`; no migration was applied by that dry-run. The owner subsequently confirmed successful application of `202612010003`. No password reset or cleanup was part of the dry-run.

For Windows recovery, [recover-phase2-live-test.mjs](../scripts/recover-phase2-live-test.mjs) and [run-phase2-automated-test.mjs](../scripts/run-phase2-automated-test.mjs) accept `PHASE2_ADMIN_PASSWORD`. When present, the value is used exactly as supplied; it is not trimmed and is never logged. Recovery signs in with the publishable key and verifies the ADMIN profile before resetting the four test users. Use the secure PowerShell wrapper documented in [PHASE2_ACCEPTANCE.md](./PHASE2_ACCEPTANCE.md); it removes the environment variable in `finally`.

## Staging-only safety boundary

The known project ref `bxsnyhzcewnzkpcvumlo` is treated as production. Fixture creation, recovery, password provisioning, acceptance, preflight, and cleanup scripts fail closed for that project and require `PHASE2_TARGET_ENV=staging` plus an exact `PHASE2_STAGING_PROJECT_REF`. See [PHASE2_STAGING_RUNBOOK.md](./PHASE2_STAGING_RUNBOOK.md) before linking or deploying a separate project. No production migration or function deployment is authorized by this repository change.

Migration `202612010004_phase2_inactive_branch_directory_guard.sql` is a local, unapplied security correction. It adds active-branch predicates to security-definer scope helpers; deploy it only to the separately reviewed staging project after a dry-run and explicit approval.
## Phase 2 final runtime configuration

Branch maps use server-side Geoapify proxies. `GEOAPIFY_API_KEY` is never sent to Web or mobile. `admin-map-tiles` authorizes ticket issuance with the authenticated Supabase JWT and uses short-lived HMAC tickets for tile GET requests. Required Function Secrets are `GEOAPIFY_API_KEY` and `TILE_TOKEN_SECRET`; neither belongs in `.env.local`.

The tile limiter/cache is in-memory and per function instance, not a whole-system quota guarantee. No Phase 2 redeploy is required unless the deployed function differs from the accepted source. GPS attendance, trusted source-IP verification, Face Verification 1:1, and Liveness Detection remain Phase 4.

## Attendance and business migration order

The recorded development baseline ends at `202612060001` and includes the face enrollment and template-read migrations. The older `202612050001` proposal is [archived](archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql) because it removes the state machine that the forward transaction reuses. Its historical rollback tests still reference that SQL.

Before a hosted rollout, confirm the development project ref and the environment classification, authenticate the CLI, and compare the remote migration ledger with the local list. The linked display name is `fnb-attendance-dev`, but the linked ref `bxsnyhzcewnzkpcvumlo` is classified as production by the CLI and the repository safety configuration. Resolve that conflict with the owner before deploying.

For the recorded baseline, `202612070001` makes the legacy transaction private, `202612070002` adds the business request table and functions, and `202612070003` adds client-reported IP provenance and MVP functions for the existing restricted enrollment role. Review the pending sequence with `npx supabase db push --dry-run` on the confirmed development target. If the ledger includes the archived version or a different sequence, reconcile the actual schema and ledger before applying. With owner approval, apply the reviewed forward migrations and deploy `attendance-verify` to the same confirmed development ref. The migrations preserve stored branch configuration and attendance history.

The Phase 5 shift workflow adds `202612070004_phase5_shift_workflow.sql` after the deployed MVP baseline. This migration extends requests, adds shift tasks, and reuses the existing overlap constraint. It needs no Edge Function deployment. Run the updated Expo client against the migrated schema.

The deployed ledger for `fnb-attendance-dev` (`bxsnyhzcewnzkpcvumlo`) includes both supplemental attendance migrations:

- `202612090001_supplemental_attendance.sql` extends `employee_requests` with supplemental request types, original timestamp snapshots, and decision notes. Approved hours are reported separately from biometric attendance.
- `202612090002_supplemental_schedule_resolution.sql` resolves a unique schedule automatically, records ambiguous candidates for authorized review, and allows eligible requests for work without a scheduled shift.

The dev ledger also includes `202612090003_shift_notifications.sql` and `202612090004_checkout_reminders.sql`. The existing minute-by-minute Cron job calls the hosted dispatcher for shift-start and checkout reminders. The post-migration Cron call returned HTTP 204. Native delivery still requires device registration and platform push configuration. [Shift notification setup](SHIFT_NOTIFICATIONS.md)

Verify the deployed versions with `npx supabase migration list --remote=bxsnyhzcewnzkpcvumlo`. The isolated SQL runner checks schedule resolution, reviewer permissions, overlap protection, approval, and reminder dispatch using local fixtures.

### Isolated attendance and business test

Use a temporary PGlite installation. The runner creates an in-memory database, replays the active SQL migrations in order, and uses fixture-only employees, schedules, trusted verifier rows, and simulated factor evidence. It uses no Supabase URL or credentials.

```powershell
$fixture = Join-Path ([System.IO.Path]::GetTempPath()) ('fnb-attendance-sql-' + [guid]::NewGuid())
npm install --prefix "$fixture" --no-package-lock @electric-sql/pglite@0.6.1
node tests/sql/run-attendance-local.mjs (Join-Path "$fixture" 'node_modules/@electric-sql/pglite/dist')
```

The fixtures cover four-factor attendance, challenge consumption, terminal replay, duplicate attempts, late arrival, early departure, overdue sessions, overnight checkout, and request decisions. The MVP fixture also rejects invalid, missing, private, and mismatched IP reports, verifies recorded provenance, and checks that API roles and the strict listener cannot execute the MVP writer. Face and liveness evidence in the SQL tests comes from a fixture. Device acceptance covers live inference.
