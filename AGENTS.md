# FNB Attendance

## Scope

Phase 1 is an Expo SDK 58 React Native MVP with Expo Router, Supabase email/password authentication, persisted sessions, and three roles: `ADMIN`, `MANAGER`, `EMPLOYEE`.

## Rules

- Keep `.env.local` unchanged and never commit it.
- Mobile code may use only the publishable/anon key in `EXPO_PUBLIC_SUPABASE_KEY`.
- Never put a Supabase service role key in the mobile app.
- Database changes must be SQL migrations under `supabase/migrations/`.
- Do not use Docker, Firebase, production deployment, or destructive database commands for Phase 1.

## Commands

```powershell
npm install
npm run typecheck
npm run lint
npm test
npm start
```

Supabase CLI commands are documented in `docs/SUPABASE.md`.
