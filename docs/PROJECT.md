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
