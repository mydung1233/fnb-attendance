# FNB Attendance

FNB Attendance is an Expo React Native MVP for attendance workflows in F&B operations.

## Phase 1 delivered

- Expo Router and TypeScript foundation.
- Supabase client using the two existing public environment variables.
- Persistent Supabase session with AsyncStorage.
- Email/password login screen and role-aware dashboard placeholder.
- `ADMIN`, `MANAGER`, and `EMPLOYEE` role model in the database.
- RLS migration for `profiles`, least-privilege grants/revokes, and role policies.
- Secure, manual first-admin bootstrap script.
- Authentication state recovery with AsyncStorage, profile validation, guarded Login â†’ Dashboard navigation, and logout state clearing.

## Phase 1 acceptance status

Automated typecheck, lint, unit tests, Expo Doctor, and Metro bundling pass on the Expo SDK 58 dependency tree. The owner confirmed the physical Expo Go SDK 58 smoke test (9/9) and the real Supabase preflight plus live RLS/RBAC suite (5/5). The Supabase client uses only the publishable key in mobile code. The owner also confirmed cleanup of the temporary MANAGER and EMPLOYEE accounts and preservation of the ADMIN account.

The auth provider deliberately keeps `onAuthStateChange` synchronous. Profile queries run outside that callback, with session/profile matching and supported-role validation before Dashboard access.

## Current limitation

Attendance business tables and workflows are intentionally out of scope for Phase 1. New user sign-up remains disabled in Supabase; administrators must create users through the Supabase dashboard or the secure bootstrap flow.

## Roadmap

1. Phase 1 — Foundation & Authentication
2. Phase 2 — Branch & Employee Management
3. Phase 3 — Shift & Scheduling
4. Phase 4 — Attendance: GPS, Face Verification 1:1, and Liveness Detection
5. Phase 5 — Requests, Timesheets & Excel Export
6. Phase 6 — Notifications, Security & Production Readiness

Phase 2 explicitly excludes attendance, check-in/check-out, face verification, and liveness detection. No Phase 2 code is implemented.

Phase 2 implementation is now being developed on a dedicated branch from the stable Phase 1 commit. Its local draft includes branches, employees, historical branch assignments, protected role-scoped screens, and a server-only account-creation function. It is not accepted or deployed remotely until migration review, Edge Function validation, live RLS tests, and device tests are completed.

## Phase 2 staging readiness

The currently linked Supabase project is treated as production. A separate `fnb-attendance-staging` project is required for remaining Phase 2 acceptance. The repository includes a staging runbook, production fail-closed script guards, a security audit, and a test report. Phase 2 remains incomplete until staging integration and business acceptance evidence is recorded.

## Final demo materials

The Vietnamese user guide is in [USER_GUIDE_VI.md](./USER_GUIDE_VI.md), and the protected project-defense sequence is in [PROJECT_DEMO_RUNBOOK.md](./PROJECT_DEMO_RUNBOOK.md). Attendance runtime is explicitly not implemented in this Phase 2 repository and must be presented as roadmap scope, not as a passing feature.
## Phase 2 final freeze

Owner acceptance is complete for Phase 2 branch/employee management, Geoapify address search, branch map interaction, and Public IPv4 configuration. The final architecture keeps Leaflet Web/native map components, shared map logic, server-side Geoapify proxies, JWT authorization, short-lived HMAC tile tickets, and styles under `src/styles`.

Owner-reported acceptance: Web and iPhone branch-map checklist 12/12 PASS; Web/iPhone Public IPv4 PASS; Web current-IP button PASS; save/reopen configuration PASS; native Wi-Fi detection PASS; native 4G/5G auto-detection rejection PASS; IP-verification checkbox PASS. Android was not physically accepted. Public IPv4 is an additional network signal, not absolute proof of company Wi-Fi. The tile limiter is instance-local/in-memory, not a whole-system quota guarantee.

GPS attendance verification, trusted source-IP checks, Face Verification 1:1, and Liveness Detection remain Phase 4 scope.
