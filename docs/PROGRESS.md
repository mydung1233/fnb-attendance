# Progress

## Phase 1 — foundation and authentication

Status: Phase 1 migrations are synchronized on Supabase cloud, the first Admin profile was bootstrapped successfully, and the project is now on Expo SDK 58. Cloud integration, device smoke test, and manual multi-role RLS verification remain to be completed.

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

## Verification notes

- Installed tree: Expo SDK `58.1.22`, React Native `0.88.1`, React `19.3.0`, Expo Router `58.0.33`, React Native Reanimated `4.7.1`, React Native Worklets `0.13.0`, TypeScript `6.0.3`, Jest `30.5.2`, Jest Expo `58.0.16`, and AsyncStorage `2.2.0`.
- `npx expo install --check` could not complete because the registry request returned `fetch failed`; it made no changes.
- The original Phase 1 migration omitted table privileges for `service_role`; the new follow-up migration grants only `SELECT`, `INSERT`, and `UPDATE` on `public.profiles`.
- `supabase db push --dry-run --remote` reports `upToDate: true` with no pending migrations.
- `supabase migration list --remote` reports local and remote `202611300001` and `202612010001`.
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
