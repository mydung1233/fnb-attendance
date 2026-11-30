# FNB Attendance

## Scope

Phase 1 is an Expo SDK 58 React Native MVP with Expo Router, Supabase email/password authentication, persisted sessions, and three roles: `ADMIN`, `MANAGER`, `EMPLOYEE`.

Phase 1 device and cloud acceptance is complete by owner confirmation: Expo Go SDK 58 smoke test 9/9 and live Supabase RLS/RBAC 5/5. Keep temporary test-user cleanup explicit and separate; never delete them without confirmation.

Roadmap: Phase 1 Foundation & Authentication; Phase 2 Branch & Employee Management; Phase 3 Shift & Scheduling; Phase 4 Attendance (GPS, Face Verification 1:1, and Liveness Detection); Phase 5 Requests, Timesheets & Excel Export; Phase 6 Notifications, Security & Production Readiness. Phase 2 must not implement attendance, check-in/check-out, or face recognition.

## Rules

- Keep `.env.local` unchanged and never commit it.
- Mobile code may use only the publishable/anon key in `EXPO_PUBLIC_SUPABASE_KEY`.
- Never put a Supabase service role key in the mobile app.
- Database changes must be SQL migrations under `supabase/migrations/`.
- Do not use Docker, Firebase, production deployment, or destructive database commands for Phase 1.
- Keep `SessionProvider` as the single authentication state source; do not call Supabase APIs from inside `onAuthStateChange`.
- Do not allow Dashboard access until both the Supabase session and a valid `profiles` row for the same user ID are loaded.

## Commands

```powershell
npm install
npm run typecheck
npm run lint
npm test
npm start
```

Supabase CLI commands are documented in `docs/SUPABASE.md`.
