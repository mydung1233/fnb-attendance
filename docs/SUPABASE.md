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
