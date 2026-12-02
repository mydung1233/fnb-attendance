# Phase 3A acceptance

## COMPLETED / ACCEPTED

The owner accepted Phase 3A on Supabase and verified fixture cleanup.

| Evidence | Result |
| --- | --- |
| Supabase project | fnb-attendance-dev (`bxsnyhzcewnzkpcvumlo`) |
| Git branch | `phase3/shift-scheduling` |
| Stable Phase 2 checkpoint | `9100cba` |
| Migration | `202612020002_phase3_shift_scheduling.sql` applied successfully |
| Local and remote migrations | 8/8 synchronized |
| Database constraints | 12/12 verified |
| RLS enabled | 6/6 tables |
| TypeScript, ESLint, Git diff check | PASS for each |
| Local Jest | 70 PASS, 18 SKIPPED |
| Phase 3A live integration | 10/10 PASS in 51.713 seconds |
| Fixture cleanup | SUCCESS for `P3A-23A4001838C1`, verified by the owner |

## Live integration results

| # | Test | Result |
| --- | --- | --- |
| 1 | Shift code, clock and break validation, including deactivate/reactivate | PASS |
| 2 | Overnight times, adjacent shifts, overlap rejection, past-date rejection, reuse after cancellation and cancellation audit | PASS |
| 3 | 06:00–12:00 snapshot preservation after template edits, note edits and employee changes, plus snapshot refresh on reschedule | PASS |
| 4 | Warnings for inactive employee, inactive branch and invalid assignment, plus cross-branch overlap rejection | PASS |
| 5 | Bulk input validation, 200-entry limit, normalized errors and count verification after atomic rollback | PASS |
| 6 | RLS scope, RPC-only writes, server-owned audit fields and anonymous denial | PASS |
| 7 | Rejection of updates and cancellation after the fixture schedule starts | PASS |
| 8 | Parallel overlapping creates commit exactly one schedule | PASS |
| 9 | Parallel update and cancellation preserve terminal state and audit | PASS |
| 10 | Parallel transfer and deactivation serialize with scoped mutations | PASS |

## Scope and limits

- Parallel live tests passed. Exhaustive coverage of controlled multi-session lock-wait interleavings remains outside this acceptance.
- Privileged maintenance outside RPCs lies outside the locking guarantee.
- See the [Phase 3B acceptance record](#phase-3b-owner-runtime-acceptance) for the current Phase 3B and Phase 3C statuses.

## Owner runbook for future authorized reruns

Verify the ref and review the dry run before approving the migration.

```powershell
Get-Content supabase/.temp/project-ref
npx supabase db push --remote --dry-run
npx supabase db push --remote
node scripts/run-phase3a-live-test.mjs --discover
```

After migration approval and apply, provide `PHASE3A_ADMIN_EMAIL` and `SUPABASE_SERVICE_ROLE_KEY` through the terminal environment using a secure injection mechanism. An interactive terminal prompts for the ADMIN password without echo. Automation can inject `PHASE3A_ADMIN_PASSWORD` and authorize exact fixture user deletion separately using `PHASE3A_DELETE_TEST_USERS=YES`. Enter the explicit cleanup confirmation when prompted interactively. Load the public URL/key through the existing `.env.local` convention.

```powershell
$env:PHASE3A_RUN_LIVE = 'YES'
node --env-file=.env.local scripts/run-phase3a-live-test.mjs
Remove-Item Env:PHASE3A_RUN_LIVE
```

The runner uses the Phase 2 Node Jest configuration, checks discovery and the exact project, and verifies the ADMIN session against the matching profile UID. Fixture creation and privileged cleanup are isolated in the parent process. Jest assertions use authenticated publishable-key sessions and receive no privileged key, database password, or access token.

The runner generates two marked branches and three marked non-admin Auth users. It prints the marker and exact IDs for recovery. The fixture users have the MANAGER A, EMPLOYEE A and EMPLOYEE B roles and assignments. Cleanup verifies fixture identities, then deletes schedules restricted to the fixture branch/user/shift sets, marked shifts, assignments for the fixture users and branches, those exact Auth users, and the two branches. If interrupted or cleanup fails, preserve the output and use its exact IDs and marker to verify and remove remaining rows in the same order, with explicit authorization for Auth user deletion. Report project, marker, exact IDs, and test and cleanup outcomes.

## UTC/Vietnam rollover and race limits

Local Jest tests check conversion at 16:59:59 UTC, 17:00:00 UTC, and UTC midnight and verify the SQL assignment expressions. For a deterministic PostgreSQL runtime conversion check after approval:

```sql
select instant, (instant at time zone 'UTC')::date as utc_date,
       (instant at time zone 'Asia/Ho_Chi_Minh')::date as business_date
from (values
  (timestamptz '2026-12-02 16:59:59+00'),
  (timestamptz '2026-12-02 17:00:00+00'),
  (timestamptz '2026-12-03 00:00:00+00')
) as cases(instant);
```

The business dates should be December 2, December 3 and December 3. Run the live suite after 17:00 UTC and before 00:00 UTC to exercise the actual RPCs while Vietnam and UTC dates differ. Avoid starting a run within a few minutes of Vietnam midnight. The started-schedule case uses the test machine clock to create and wait on a near-term fixture. The accepted run passed the parallel cases. A request intentionally held across its start time is an example of an interleaving that requires a controlled multi-session SQL test.

## Phase 3B owner runtime acceptance

**COMPLETED / ACCEPTED** for the tested MVP scope. The owner confirmed 15/15 runtime checks on branch `phase3/shift-scheduling` with `fnb-attendance-dev` (`bxsnyhzcewnzkpcvumlo`). The stable Phase 3A checkpoint is `9e30081`.

The implementation includes `/shifts` and `/schedules`, ADMIN/MANAGER management, desktop weekly and mobile daily layouts, single and atomic bulk scheduling, snapshot preservation, editing, cancellation with reason, validity warnings, Vietnamese error messages, and the Vietnam business timezone (`Asia/Ho_Chi_Minh`).

### Owner-confirmed runtime results

| # | Check | Result |
| --- | --- | --- |
| 1 | Desktop Web displays the weekly schedule | PASS |
| 2 | iPhone displays the daily schedule | PASS |
| 3 | Single scheduling succeeds | PASS |
| 4 | Overlapping schedules for the same employee are rejected | PASS |
| 5 | Adjacent shifts are permitted | PASS |
| 6 | Bulk scheduling succeeds | PASS |
| 7 | A failed bulk request rolls back the entire batch | PASS |
| 8 | Schedule editing succeeds | PASS |
| 9 | Schedule snapshots are preserved | PASS |
| 10 | Note editing with an inactive shift template succeeds | PASS |
| 11 | Cancellation with a reason succeeds | PASS |
| 12 | Invalid schedule warnings display correctly | PASS |
| 13 | MANAGER authorization succeeds | PASS |
| 14 | EMPLOYEE authorization succeeds | PASS |
| 15 | Phase 1 and Phase 2 regression checks succeed | PASS |

### Automated verification

| Gate | Result |
| --- | --- |
| TypeScript | PASS |
| ESLint | PASS |
| Jest | 84 PASS, 18 SKIPPED, 0 FAIL |
| Expo Doctor | 20/20 PASS, per implementation report |
| Git diff check | PASS |
| Web export | SUCCESS, per implementation report |

The rendering fix converts string conditions to booleans in `ScheduleForm`, `ScheduleScreen`, and `ShiftScreen` so an empty string cannot become a direct child of a React Native `View`. Two Jest regression cases cover empty and nonempty lookup errors. The owner subsequently confirmed the schedule screens on Desktop Web and iPhone.

### Remaining limitations

- Android runtime is **NOT TESTED**. Narrow mobile Web browser acceptance is unconfirmed.
- Historical employee names outside the current MANAGER directory scope may fall back to the employee UUID.
- Phase 3A concurrency limitations continue to apply. Controlled multi-session lock-wait interleavings lack exhaustive coverage, and privileged maintenance outside RPCs is outside the locking guarantee.
- The acceptance evidence includes no inventory or cleanup confirmation for owner-created Phase 3B runtime data. Its remaining state is unknown.
- Phase 3C is **READY TO IMPLEMENT** and **NOT IMPLEMENTED**. Employee personal scheduling and dashboard integration belong to Phase 3C.
