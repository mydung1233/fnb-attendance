# Phase 1 Acceptance

## Scope

Phase 1 covers Expo SDK 58, Expo Router, Supabase email/password authentication, persisted sessions, the `ADMIN`/`MANAGER`/`EMPLOYEE` roles, and `profiles` RLS/RBAC. Phase 2 is out of scope.

## Acceptance status

| Area | Status | Evidence |
| --- | --- | --- |
| Expo SDK 58 dependency tree | PASS | `npm list --depth=0`, Expo config, and Expo Doctor |
| TypeScript | PASS | `npm run typecheck` |
| Lint | PASS | `npm run lint` |
| Automated tests | PASS | `npm test`: 17 passed; opt-in cloud suites are skipped in the default local run |
| Expo Doctor | PASS | 20/20 checks passed |
| Auth state/navigation fix | PASS | SessionProvider regression tests and Metro bundle |
| Device smoke test | PASS — user-confirmed | User confirmed all 9 Expo Go SDK 58 checks on a phone |
| Migration synchronization | PASS | Local/remote migration list matches `202611300001`, `202612010001` |
| Admin account preservation | PASS | No Admin account or password mutation performed by acceptance tests |
| Live ADMIN/MANAGER/EMPLOYEE integration | PASS — user-confirmed | Preflight passed for all three real accounts; live suite passed 5/5 |
| Live RLS/RBAC matrix | PASS — user-confirmed | Profile reads, updates, role escalation prevention, anonymous denial, session/logout all passed |
| Test-user cleanup | PASS — owner-confirmed | MANAGER and EMPLOYEE test accounts deleted; ADMIN excluded |
| Phase 1 acceptance commit | PASS | `272418dfe96016b4e825460b9b4fb9ca419d1c58` |

## Live test runner status

The Windows `spawn EINVAL` path is fixed by launching Jest through Node's `process.execPath`. The earlier `AuthUnknownError: "undefined" is not valid JSON` path is addressed by running backend tests with [jest.integration.config.js](../jest.integration.config.js), using Node's native fetch environment instead of `jest-expo` setup. A native preflight now validates connectivity and each role's sign-in/profile UID/role before any RLS mutation tests start.

This is a test-harness fix only. The owner subsequently confirmed the preflight and all five live RLS/RBAC tests passed.

The first live run passed four tests and reported the anonymous-access test as failed because it expected `read.error` to be null. The deployed migration explicitly has `REVOKE ALL ON public.profiles FROM anon`, so Supabase returning PostgreSQL code `42501` is the intended result. The test was corrected to require `42501`, verify no profile data is returned, run the anonymous UPDATE attempt, and compare the profile before and after through the ADMIN session. A rerun is required before Phase 1 can be marked complete.

## Automated verification

```text
npm run typecheck       PASS
npm run lint            PASS
npm test                PASS (13 passed; cloud suites skipped unless enabled)
npx expo-doctor@latest  PASS (20/20)
node --check            PASS for test-user setup, runner, and cleanup scripts
```

## Live test procedure

1. Create two dedicated temporary accounts with `scripts/create-phase1-test-users.mjs` only after owner approval.
2. Run `scripts/run-phase1-rls-test.mjs` using the publishable key and separate sessions for all three roles.
3. Confirm own/other profile reads, `full_name` updates, denied role elevation, denied cross-user edits, unauthenticated access, sessions, and logout.
4. Confirm test names/roles are restored by the test output and final verification.
5. Delete only the two temporary accounts with `scripts/cleanup-phase1-test-users.mjs` after owner approval.

Secret keys and passwords must be entered locally and must never be added to this document, source code, `.env.local`, Git, or chat.

## Final sign-off evidence

The owner confirmed Expo Go SDK 58 device testing at 9/9 PASS, including Login, Dashboard, Logout, navigation, and session persistence. The owner also confirmed native Supabase preflight for ADMIN, MANAGER, and EMPLOYEE and the live RLS/RBAC suite at 5/5 PASS, including anonymous `42501` denial and verification that unauthorized writes did not change profile data.

The temporary MANAGER and EMPLOYEE accounts were deleted by the owner. The owner confirmed the ADMIN account remains intact. Phase 1 is functionally accepted by owner evidence and recorded at commit `272418dfe96016b4e825460b9b4fb9ca419d1c58`.

## Roadmap boundary

Phase 2 is Branch & Employee Management. Attendance, check-in/check-out, face verification, and liveness detection are excluded from Phase 2 and remain unimplemented until a later phase.

## Final correction

The historical notes above describe intermediate checkpoints. The final owner-confirmed state is: device smoke test 9/9 PASS, live preflight 3/3 PASS, live RLS/RBAC 5/5 PASS, temporary MANAGER and EMPLOYEE accounts cleaned up, and the ADMIN account preserved. The Phase 1 acceptance commit is `272418dfe96016b4e825460b9b4fb9ca419d1c58`.
