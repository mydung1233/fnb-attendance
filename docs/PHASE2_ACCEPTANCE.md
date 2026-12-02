# Phase 2 Acceptance — Branch & Employee Management

## Scope

Phase 2 covers branch configuration, employee business metadata, branch assignments, and role-scoped management for `ADMIN`, `MANAGER`, and `EMPLOYEE`.

Attendance, check-in/check-out, GPS verification, shift scheduling, face verification, liveness detection, timesheets, payroll, and notifications are out of scope.

## Current status

| Area | Status | Evidence |
| --- | --- | --- |
| Phase 1 baseline preserved | PASS | Branch created from `272418d` |
| Database design | PASS — local draft | `docs/PHASE2_DESIGN.md` |
| Migration syntax/design review | PASS — local only | `202612010002_phase2_branch_employee_management.sql` |
| Remote migration and RLS | PASS — deployed, live acceptance pending | Owner-confirmed remote history is synchronized through 202612010003; SQL Editor confirmed RLS enabled on profiles, branches, employees, and branch_assignments |
| TypeScript | PASS | `npm run typecheck` |
| Lint | PASS | `npm run lint` |
| Unit/regression tests | PASS | `npm test -- --runInBand`: 11 suites passed, 61 tests passed, 8 skipped |
| Edge Function dependency resolution | PASS | User-confirmed Deno 2.9.8; function-local `deno.json` and `deno.lock` pin `npm:@supabase/supabase-js@2.119.2` with integrity hashes |
| Edge Function Deno verification | PASS | User-confirmed `deno check` normal/frozen lockfile and `deno lint` passed; one file checked |
| Edge Function | PASS — deployed, live invocation pending | Owner-confirmed deployment; CLI remote list reports ACTIVE and verify_jwt true |
| Expo Doctor | PASS | Latest owner-run result: 20/20 checks passed, no issues detected |
| Device UI test | PENDING | Requires local Expo Go run with the existing five test accounts |
| Live RLS/RBAC | PASS — owner-confirmed baseline | Existing fixture `EBC7B69D8C1B`; reported run had 5 tests passed, 5/5; enhanced suite has 6 tests and needs rerun |
| Phase 2 acceptance | NOT COMPLETE | Baseline cloud suite passed; enhanced live cases, device UI, and cleanup remain pending |

## Pre-deployment authorization matrix

| Capability | ADMIN | MANAGER | EMPLOYEE | anon |
| --- | --- | --- | --- | --- |
| Read all branches/employees/assignments | Allow | Deny | Deny | Deny |
| Read current assigned branch | Allow | Allow | Allow | Deny |
| Read employees in assigned branch | Allow | Allow | Own only | Deny |
| Create/update branch | Allow | Deny | Deny | Deny |
| Create managed account via Edge Function | Allow | Deny | Deny | Deny |
| Assign/transfer employee | Allow via guarded RPC | Deny | Deny | Deny |

## Two-branch acceptance plan

Create two active branches with distinct codes. Assign separate MANAGER and EMPLOYEE accounts to Branch A and verify Branch B is absent from their reads. Reassign only the employee to Branch B; verify Branch A no longer exposes that employee and Branch B exposes it only to an authorized manager. Repeat with an inactive branch and inactive employee. Run two concurrent transfers for one employee and verify exactly one current row (`ended_at is null`).

## Final live acceptance evidence (owner-confirmed)

Fixture tag: `EBC7B69D8C1B`. Migration `202612010003` was applied successfully. Recovery used `PHASE2_ADMIN_PASSWORD` populated from PowerShell `Read-Host -AsSecureString`; recovery exit code was `0`, and no `UV_HANDLE_CLOSING` error occurred.

The executed cloud suite reported `Test Suites: 1 passed, 1 total`, `Tests: 5 passed, 5 total`, and `PHASE 2 RECOVERY LIVE TESTS: PASS`:

| Live test | Result | Coverage |
| --- | --- | --- |
| Fixture sessions resolve to expected roles | PASS | ADMIN, two MANAGER, two EMPLOYEE sessions and profile roles |
| Managers see only their own branch | PASS | Protected directory RPC branch isolation |
| Employees see own row, not the other branch | PASS | Self visibility and cross-branch denial |
| anon/MANAGER/EMPLOYEE cannot invoke admin Edge Function | PASS | HTTP 401/403 authorization boundary |
| Concurrent admin transfers | PASS | Advisory-lock serialization and exactly one current assignment |

The original concurrent test invoked a restore to Branch A, but the reported run did not include a separate read assertion for the restored branch. The enhanced suite now includes that assertion and assignment-history verification; it is `PENDING` until the owner reruns the existing fixture recovery/live command. No new fixture is required.

## Acceptance coverage status

| Criterion | Status | Notes |
| --- | --- | --- |
| Duplicate branch code | PENDING live | Unique lower-case index is regression-guarded locally; no duplicate remote insert was attempted |
| Duplicate employee code | PENDING live | Unique lower-case index is regression-guarded locally; no duplicate remote insert was attempted |
| Duplicate email | PENDING live | Supabase Auth uniqueness/Edge Function error path not separately exercised |
| Invalid GPS/radius | PASS local / PENDING DB live | Client validation and SQL constraints are covered locally; no remote mutation test run |
| ADMIN creates account through Edge Function | PARTIAL | Existing fixture creation used the function; no separate final acceptance assertion was recorded |
| EMPLOYEE cannot change branch | PENDING rerun | Enhanced live denial test added; not included in the reported 5-test run |
| MANAGER cannot elevate role | PENDING rerun | Enhanced live denial test added; not included in the reported 5-test run |
| Inactive branch | PENDING live | Requires temporary remote state change and restoration |
| Inactive employee | PENDING live | Requires temporary remote state change and restoration |
| Assignment history | PENDING rerun | Enhanced restore/history assertion added |
| Session persistence/logout | PASS Phase 1 evidence | Owner-confirmed Phase 1 device/session acceptance; not part of the 5 Phase 2 cloud tests |
| Phase 1 authentication regression | PASS | Existing auth-state/RBAC tests and owner-confirmed Phase 1 acceptance |
| Expo Go UI for all roles | PENDING | Requires device run |

Phase 2 remains `NOT COMPLETE` until the pending live cases and Expo Go checklist are completed. Cleanup remains a separate, explicit final action and has not been run.

## Business acceptance environment and run order

The business runner now reads the existing `EXPO_PUBLIC_SUPABASE_URL` from `.env.local` through `node --env-file=.env.local`; it does not require a duplicate `SUPABASE_URL`. It requires `PHASE2_EXPO_PASSWORD` because the inactive branch and inactive employee checks sign in as MANAGER and verify protected reads with a real fixture session. The temporary password is assigned to the four existing non-ADMIN fixture accounts by [prepare-phase2-expo-password.mjs](../scripts/prepare-phase2-expo-password.mjs).

The unified PowerShell wrapper is [run-phase2-final-acceptance.ps1](../scripts/run-phase2-final-acceptance.ps1). It asks once for the existing ADMIN password and one temporary fixture password, and reads the service-role Secret Key from the clipboard after the owner copies it. It then runs, in order:

1. enhanced recovery/live tests, including restore and history assertions;
2. temporary password preparation for the four non-ADMIN fixture accounts;
3. the marker-bound business acceptance runner;
4. Expo Go checks using the same temporary password.

Before those stages, the wrapper runs [phase2-final-preflight.mjs](../scripts/phase2-final-preflight.mjs): environment/policy checks, project-ref validation, DNS/HTTPS/Node fetch checks, read-only service-key authentication, manifest/marker validation, and a Jest smoke test with server credentials removed. Network failures report only a safe category and cause code. The wrapper requires the existing `.phase2-test-fixture-manifest.json` and tag `EBC7B69D8C1B`, loads `.env.local` for `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY`, never prints credentials, and removes the clipboard value, credential variables, and unmanaged memory copies in `finally`. Each remote-write stage still requires its own exact confirmation phrase. It does not cleanup the supplementary acceptance account.

Run from the repository root after owner approval:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\run-phase2-final-acceptance.ps1
```

If the wrapper stops before the business runner, inspect the exact PASS/FAIL stage before rerunning. The temporary password is not changed again unless the password-preparation stage is explicitly rerun. After Expo Go evidence is recorded, cleanup remains a separate owner-confirmed operation.

The service-key preflight uses the verified request shape `GET https://<project-ref>.supabase.co/rest/v1/` with `apikey: sb_secret_...` and `Accept: application/openapi+json`. It deliberately does not send the Secret Key as `Authorization: Bearer ...`; ADMIN authentication remains a separate publishable-key password check. A mock regression test verifies the HTTP 200 request shape and absence of the Bearer header.

## Unified business-acceptance runner

The prepared runner is [run-phase2-business-acceptance.mjs](../scripts/run-phase2-business-acceptance.mjs). It reads the existing manifest and requires tag `EBC7B69D8C1B`; it does not create the current fixture. Before any remote write it verifies ADMIN with the publishable key and requires:

```text
RUN PHASE2 BUSINESS ACCEPTANCE WRITES EBC7B69D8C1B
```

It then verifies database state after each case: duplicate branch code, duplicate employee code, duplicate email, invalid GPS, invalid radius, positive ADMIN Edge Function creation, inactive branch hide/restore, inactive employee filter/restore, and Employee A's current assignment. The positive Edge Function account uses marker `P2-ACCEPT-EBC7B69D8C1B` and is recorded in the ignored metadata file `.phase2-business-acceptance-manifest.json` without credentials.

```powershell
$adminPasswordSecure = Read-Host 'Existing ADMIN password' -AsSecureString
$expoPasswordSecure = Read-Host 'Temporary password for four fixture accounts' -AsSecureString
$adminPasswordPtr = [IntPtr]::Zero
$expoPasswordPtr = [IntPtr]::Zero
$acceptanceExitCode = 1
try {
  $adminPasswordPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($adminPasswordSecure)
  $expoPasswordPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($expoPasswordSecure)
  $env:PHASE2_ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($adminPasswordPtr)
  $env:PHASE2_EXPO_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($expoPasswordPtr)
  node --env-file=.env.local scripts/run-phase2-business-acceptance.mjs
  $acceptanceExitCode = $LASTEXITCODE
}
finally {
  if ($adminPasswordPtr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($adminPasswordPtr) }
  if ($expoPasswordPtr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($expoPasswordPtr) }
  Remove-Variable adminPasswordSecure, expoPasswordSecure, adminPasswordPtr, expoPasswordPtr -ErrorAction SilentlyContinue
  Remove-Item Env:PHASE2_ADMIN_PASSWORD, Env:PHASE2_EXPO_PASSWORD -ErrorAction SilentlyContinue
}
if ($acceptanceExitCode -ne 0) { exit $acceptanceExitCode }
```

The runner does not cleanup the supplementary account. After all evidence is reviewed, cleanup is a separate exact-marker command:

```powershell
node --env-file=.env.local scripts/cleanup-phase2-business-acceptance.mjs
```

Cleanup requires `DELETE PHASE2 BUSINESS ACCEPTANCE DATA EBC7B69D8C1B`, verifies the positive account marker and non-ADMIN role, deletes only that supplementary Auth account, confirms no employee row remains, and removes only the supplementary metadata file.

## Secure Expo Go fixture credentials

To avoid entering four emails/passwords manually, set one temporary password for the four existing MANAGER/EMPLOYEE fixture accounts. The script derives all UIDs/emails from the existing manifest, refuses ADMIN, requires `SET PHASE2 EXPO PASSWORD EBC7B69D8C1B`, and never prints the password:

```powershell
$expoPasswordSecure = Read-Host 'Temporary password for Phase 2 fixture accounts' -AsSecureString
$expoPasswordPtr = [IntPtr]::Zero
try {
  $expoPasswordPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($expoPasswordSecure)
  $env:PHASE2_EXPO_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($expoPasswordPtr)
  node --env-file=.env.local scripts/prepare-phase2-expo-password.mjs
}
finally {
  if ($expoPasswordPtr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($expoPasswordPtr) }
  Remove-Variable expoPasswordSecure, expoPasswordPtr -ErrorAction SilentlyContinue
  Remove-Item Env:PHASE2_EXPO_PASSWORD -ErrorAction SilentlyContinue
}
```

This is an explicit remote password write for only the four non-ADMIN fixture users; it must be run separately after owner approval. It does not change the ADMIN account or `.env.local`.

## Final automated rerun and cleanup sequence

1. Reuse `.phase2-test-fixture-manifest.json` and tag `EBC7B69D8C1B`; do not run the fixture creator.
2. Use the secure `PHASE2_ADMIN_PASSWORD` PowerShell wrapper below to rerun recovery. This resets only the four existing test users after validation; it never resets ADMIN.
3. The enhanced live suite verifies restore-to-Branch-A, assignment history, employee transfer denial, and manager self-promotion denial.
4. Perform the Expo Go role checklist below.
5. Only after all results are recorded, run the separate cleanup script with its exact confirmation. Never automate cleanup.

## Expo Go Vietnamese UI checklist

Run with the existing fixture accounts and record each item as `PASS`, `FAIL`, or `SKIPPED`:

| Role | Checklist |
| --- | --- |
| ADMIN | Đăng nhập thành công; thấy `Quản trị hệ thống`; mở danh sách Chi nhánh; tạo/sửa dữ liệu hợp lệ; thấy Nhân viên; tạo tài khoản MANAGER/EMPLOYEE qua Edge Function; chọn chi nhánh; đăng xuất; đăng nhập lại; đóng/mở app và xác nhận session persistence |
| MANAGER A/B | Đăng nhập đúng role; chỉ thấy Nhân viên/chi nhánh được phân công; không thấy dữ liệu branch đối diện; không thấy nút quản trị; refresh danh sách; đăng xuất |
| EMPLOYEE A/B | Đăng nhập đúng role; thấy dữ liệu bản thân và branch hiện tại; không thấy branch đối diện; không có quyền tạo/sửa branch hoặc nhân viên; đăng xuất |

Also record invalid input checks: mã chi nhánh trùng, tọa độ ngoài phạm vi, bán kính ngoài `10..5000`, mã nhân viên trùng, email trùng, branch inactive, employee inactive, and assignment history.

If a future live test or deployment follow-up fails, do not run destructive rollback SQL. Keep the migration/function boundary unchanged, inspect exact fixture IDs, and preserve the existing ADMIN account. The Edge Function compensates a failed database transaction by deleting only the newly created Auth user; if that deletion fails it reports manual cleanup.

## Safety boundary

The remote deployment and live-test entries above are historical, owner-provided evidence from the previously named development target. In the current master-task context, the linked project ref `bxsnyhzcewnzkpcvumlo` is treated as PRODUCTION. No current production deployment, migration, fixture, password, cleanup, or acceptance write is authorized by this audit. No Phase 1 migration was modified. No attendance or face-recognition code was added. Service-role credentials remain server-only in the Edge Function and exact-ID cleanup utility; they are never passed to live client tests. Phase 2 is not marked complete.

## Edge Function dependency isolation

The Expo root `package.json` remains unchanged at `@supabase/supabase-js: ^2.120.0`. The Edge Function uses its own `deno.json` import map and exact `@supabase/supabase-js` version `2.119.2`, released on 2026-11-19. The function-local `deno.lock` is present, is not ignored by Git, and locks the SDK dependency tree with integrity hashes. Supabase CLI `functions deploy --use-api` is supported by the verified CLI help and bundles server-side without Docker; `verify_jwt = true` remains configured.

## Deployment evidence and reproducibility limit

Historical remote target: fnb-attendance-dev / bxsnyhzcewnzkpcvumlo. The owner reports that the API deployment upload listed deno.json and index.ts, and did not list deno.lock. The local lockfile therefore proves and reproduces pre-deploy Deno resolution, but the upload listing does not prove that the remote API bundle consumes or stores the lockfile.

Read-only CLI verification after the historical deployment reported: admin-create-employee ACTIVE, verify_jwt true, and import_map true. The pre-approval dry-run reported only 202612010003 pending and applied nothing; the owner subsequently confirmed successful remote application of 202612010003.

## Prepared live-test workflow (not executed)

The fixture creator uses the existing ADMIN session and the publishable key to create exactly two branches and four accounts through the deployed Edge Function. It does not use the service-role key to impersonate a client. It prints IDs but never prints passwords. The cleanup script is separate, requires exact IDs, refuses any target whose profile is ADMIN, and requires exact confirmation.

```powershell
node --env-file=.env.local scripts/create-phase2-test-fixtures.mjs
# after owner approval and recording the manifest:
node --env-file=.env.local scripts/run-phase2-live-test.mjs
# cleanup is separate and never automatic:
node --env-file=.env.local scripts/cleanup-phase2-test-fixtures.mjs
```

The automated suite covers real sessions, publishable-key access, role verification, manager branch isolation, employee self-only visibility, anonymous/non-admin Edge Function rejection, concurrent transfer serialization, and restoration to Branch A. Manual cases still required are duplicate branch/employee rejection, invalid GPS/radius, inactive branch/employee behavior, self-promotion/self-transfer, assignment history review, positive ADMIN Edge Function create, and Phase 1 regression/device checks.

## Automated fixture orchestration

The single-command orchestration is [run-phase2-automated-test.mjs](../scripts/run-phase2-automated-test.mjs). It verifies the Supabase URL project ref, accepts the existing ADMIN password once, verifies the ADMIN session/profile using the publishable key, asks for `CREATE AND TEST PHASE2 FIXTURES`, generates a unique TAG, creates two branches and four accounts through the deployed Edge Function, invokes the live Jest runner in memory, and prints a PASS/FAIL result. It never invokes cleanup. The metadata-only manifest is [ignored by Git](../.gitignore) and blocks another run until the previous fixture set is handled.

```powershell
node --env-file=.env.local scripts/run-phase2-automated-test.mjs
```

The automated path uses the reserved `example.com` test domain and 24-character random passwords. Passwords are not placed in the manifest, source, `.env.local`, or logs. A partial failure retains only branch/account metadata and exact IDs for separate cleanup.

## Automated live-test recovery

The original live run created the fixture set but failed before tests because the Phase 2 Jest config used `babel-preset-expo`, which caused Node-only loading of `expo/virtual/env.js`. The Phase 2 config now uses only `@babel/preset-typescript` and `@babel/plugin-transform-modules-commonjs`; the mobile Jest configuration is unchanged. The runner executes a no-remote-write smoke test before fixture creation.

For the existing manifest, [recover-phase2-live-test.mjs](../scripts/recover-phase2-live-test.mjs) validates the exact project ref, branch markers, Auth email, profile role, employee code, and current assignment for exactly four manifest UIDs. It then requires `RESET AND TEST PHASE2 FIXTURES`, resets only those four test passwords using a temporary service key, and runs client tests with the new passwords in memory. It never resets ADMIN and never performs cleanup.

## Two-branch test matrix

| Actor | Branch A | Branch B | Expected result |
| --- | --- | --- | --- |
| ADMIN | full management | full management | can manage both; Edge Function allows only MANAGER or EMPLOYEE |
| MANAGER A | assigned employees/branch | no rows | cross-branch reads denied |
| MANAGER B | no rows | assigned employees/branch | cross-branch reads denied |
| EMPLOYEE A | own row/current branch | no rows | no self-promotion or self-transfer |
| EMPLOYEE B | no rows | own row/current branch | no cross-branch access |

## Approved commands

```powershell
npx supabase db push --dry-run --remote=bxsnyhzcewnzkpcvumlo
npx supabase db push --remote=bxsnyhzcewnzkpcvumlo
npx supabase functions deploy admin-create-employee --remote=bxsnyhzcewnzkpcvumlo --use-api
```

The two write commands are prepared only; they were not run by this review. If deployment fails, do not run destructive rollback SQL. Inspect exact fixture IDs and preserve the existing ADMIN account.

## Service-role grant correction (2026-12-01)

Remote recovery failed at the service-role branch read with PostgreSQL `42501` (`permission denied for table branches`). Secret Key format validation passed. Local migration `202612010003_phase2_fix_service_role_grants.sql` adds only the reviewed privileges: `profiles` `SELECT/INSERT/UPDATE` for bootstrap and marker verification; `branches` `SELECT/DELETE` for recovery and cleanup; `employees` `SELECT` for marker and duplicate-code checks; and `branch_assignments` `SELECT/DELETE` for marker verification and cleanup.

No `GRANT ALL`, client-role grant, or RLS policy change was added. The migration was subsequently applied remotely by owner confirmation. Recovery validation now runs before readline/raw-mode initialization, with one guarded cleanup path for readline, raw mode, and temporary passwords. Fixture tag `EBC7B69D8C1B`, manifest, ADMIN account, and remote fixture data remain unchanged.

## Windows ADMIN password recovery

Recovery now prefers `PHASE2_ADMIN_PASSWORD` when the variable exists, using its exact value without trimming or transformation. If it is absent, the hidden prompt remains available. Auth failures report only `code` and `status`; the ADMIN session is verified with the publishable key before any of the four fixture passwords are reset. The service key is removed from the Jest child environment by the existing live-test runner. The automated runner uses the same environment-password path.

Use this PowerShell pattern from a trusted terminal. It never prints the password and removes the temporary environment variable in `finally`:

```powershell
$adminPasswordSecure = Read-Host 'Existing ADMIN password for live tests' -AsSecureString
$adminPasswordPtr = [IntPtr]::Zero
$recoveryExitCode = 1
try {
  $adminPasswordPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($adminPasswordSecure)
  $env:PHASE2_ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($adminPasswordPtr)
  node --env-file=.env.local scripts/recover-phase2-live-test.mjs
  $recoveryExitCode = $LASTEXITCODE
} finally {
  if ($adminPasswordPtr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($adminPasswordPtr) }
  Remove-Variable adminPasswordSecure, adminPasswordPtr -ErrorAction SilentlyContinue
  Remove-Item Env:PHASE2_ADMIN_PASSWORD -ErrorAction SilentlyContinue
}
if ($recoveryExitCode -ne 0) { exit $recoveryExitCode }
```

## Local CRUD finalization evidence

The recovered local migration [202612010005_phase2_employee_update_rpc.sql](../supabase/migrations/202612010005_phase2_employee_update_rpc.sql) is unchanged from the recorded source. The employee detail screen now sends `full_name`, `phone`, `employment_type`, `start_date`, and `is_active` to `admin_update_employee_record`. Local tests verify the RPC name and argument contract, ADMIN-only authorization markers, deactivation input, and that the function updates `profiles` before `employees` in one PL/pgSQL transaction.

| Criterion | Status | Evidence boundary |
| --- | --- | --- |
| Local ADMIN update contract | PASS | Jest unit/static contract tests; no cloud write |
| Local deactivation contract | PASS | Jest unit/static contract tests; no cloud write |
| EMPLOYEE/MANAGER update denial contract | PASS | Migration authorization assertions; live denial not executed |
| Live migration 005 behavior | NOT TESTED | Migration remains local and unapplied in this review |
| Live branch isolation after update | NOT TESTED | No Production or staging connection permitted |
| Expo Go CRUD/UI acceptance | NOT TESTED | Requires owner-run device test |

The historical owner-confirmed Phase 2 baseline remains valid as recorded above, but it does not cover the newly recovered migration 005. Therefore Phase 2 is not marked complete.

## Final local UI pass

The local UI now covers branch GPS/radius editing, employee/manager search and filters, non-destructive active-state changes, confirmed branch reassignment, and visible query/not-found errors. These changes are verified by TypeScript, ESLint, and Jest locally. Expo Go and live role isolation remain owner-run acceptance items.

The latest UI regression run also verifies the Add Employee/Add Branch route targets, form submit handlers, edit/deactivate action wiring, and ADMIN-only create visibility. This is a source-level regression contract, not a substitute for Expo Go interaction testing.

## Branch location/network preparation

Local migration `202612020001_phase2_branch_location_network_config.sql` adds `wifi_public_ipv4` and `wifi_verification_enabled` without changing existing migrations. Geoapify autocomplete is intentionally server-proxied through `admin-places-proxy`; no Geoapify key is exposed to the mobile app. Live address behavior is BLOCKED until the owner configures the Supabase Function secret and approves deployment. Public IPv4 detection is a convenience signal only and is not accepted as proof of Wi-Fi identity.
# Phase 2 final owner acceptance

Owner confirmed acceptance and requested a freeze.

| Area | Result |
| --- | --- |
| Web and iPhone branch map checklist | PASS — 12/12 |
| Public IPv4 on Web and iPhone | PASS |
| Web current-IP button | PASS |
| Save and reopen IP configuration | PASS |
| Native Wi-Fi retrieval | PASS |
| Native 4G/5G automatic retrieval rejection | PASS |
| IP-verification checkbox | PASS |
| DNS/device/network changes | NONE |

Android was not physically accepted. Public IPv4 is an additional signal, not absolute Wi-Fi identity proof. The in-memory tile limiter is not a whole-system quota guarantee. GPS attendance verification, trusted source-IP checks, Face Verification 1:1, and Liveness Detection remain Phase 4 scope.
