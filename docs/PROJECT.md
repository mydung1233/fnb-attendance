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

## Current limitation

Attendance business tables and workflows are intentionally out of scope for Phase 1. New user sign-up remains disabled in Supabase; administrators must create users through the Supabase dashboard or the secure bootstrap flow.
