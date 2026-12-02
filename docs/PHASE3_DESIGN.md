# Phase 3A — Database, Security & Scheduling Engine

Phase 3A adds shift templates and scheduling in migration `202612020002_phase3_shift_scheduling.sql`. Phase 3A is **COMPLETED / ACCEPTED** at stable checkpoint `9e30081`. The owner applied the migration on fnb-attendance-dev, confirmed 8/8 migrations synchronized and verified 10/10 live tests and fixture cleanup. Phase 3B is **COMPLETED / ACCEPTED** for the tested MVP scope. Phase 3C is **READY TO IMPLEMENT** and **NOT IMPLEMENTED**.

## Data and validation

- `shifts` uses branch-scoped, normalized codes and times from 00:00 up to, but excluding, 24:00. Start and end must differ. Overnight shifts end on the following local date. Break minutes must be nonnegative and shorter than the shift, using whole minutes rounded down.
- `work_schedules` references `employees(user_id)`, `branches(id)`, and `shifts(id, branch_id)` via a composite foreign key. It stores Vietnam `work_date`, shift code/name/break snapshots, computed timestamps, and `SCHEDULED` or `CANCELLED` status.
- Updates to templates leave existing schedules intact. Editing only a note preserves every snapshot and timestamp, including when the template is inactive. Changing only the employee validates the employee and current branch assignment while preserving the snapshot. Changing the shift, branch, or work date requires active targets and recomputes the snapshot.
- Notes are optional and limited to 500 characters after trimming. Cancelling requires a reason of 1–500 characters. The database records the actor and timestamps. The cancellation actor FK restricts profile deletion while referenced.
- `btree_gist` excludes overlapping `SCHEDULED` intervals for each employee across all branches. Half-open intervals permit adjacent shifts. Cancelled rows release their intervals.
- Bulk creation accepts a nonempty JSON array of up to 200 items with employee UUID, finite work date, and optional string note. Duplicate employee/date pairs are rejected. Any failed entry rolls back the whole batch.

## Business date and access

Shift timestamps use `Asia/Ho_Chi_Minh`. A current assignment has `ended_at IS NULL` and `assigned_at <= (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`. Phase 3A aligns the Phase 2 assignment RPC and assignment column default with the same date. The assignment schema supports current assignments and history. Future effective-dated assignments are outside the MVP.

Authenticated users have SELECT grants with RLS. ADMIN can read all scheduling rows. Active MANAGERs can read their active assigned branch. Active EMPLOYEEs can read their own schedules. All client mutations use security-definer RPCs. A service-role fixture process has SELECT/DELETE for the two scheduling tables.

| RPC | Access and behavior |
| --- | --- |
| `phase3_shift_create` | ADMIN or scoped MANAGER, active branch |
| `phase3_shift_update`, `phase3_shift_set_active` | ADMIN or scoped MANAGER, immutable branch |
| `phase3_work_schedule_create`, `phase3_work_schedule_bulk_create` | ADMIN or scoped MANAGER, active and assigned targets, start in the future |
| `phase3_work_schedule_update` | ADMIN or MANAGER authorized for latest source and target branches, SCHEDULED and before start |
| `phase3_work_schedule_cancel` | ADMIN or MANAGER authorized for latest source branch, SCHEDULED and before start |
| `phase3_list_schedule_validity` | Same scope as schedule reads, limited to upcoming SCHEDULED rows |

Validity returns `EMPLOYEE_INACTIVE`, `BRANCH_INACTIVE`, or `ASSIGNMENT_INVALID` in that order of precedence. An inactive shift template has no bearing on validity. Branch and employee changes leave scheduled rows in place.

## Locking and concurrency

Phase 2 `admin_assign_user_to_branch` uses the single bigint advisory lock `pg_advisory_xact_lock(hashtextextended(requested_user_id::text, 0))` with a bare UUID and seed 0. The Phase 3A replacement preserves that key and checks authorization and active targets under the shared lock order. Authenticated assignment writes use the RPC. `admin_update_employee_record` takes ordinary row locks through its profile update followed by its employee update. Branch updates and deactivations take an ordinary branch row lock through UPDATE. The Phase 2 employee/branch BEFORE UPDATE triggers set `updated_at` without acquiring other locks.

1. Lock the actor profile FOR SHARE to keep the role stable.
2. Acquire sorted, deduplicated employee advisory keys for affected employees and the MANAGER actor. Then lock the corresponding employee rows FOR SHARE.
3. Lock applicable branch rows FOR NO KEY UPDATE in UUID order. This coordinates branch updates and template changes with scheduling. Parent row lock modes are compatible with FK KEY SHARE.
4. For shift and schedule edits, reread the latest row FOR UPDATE. Recheck scope before disclosing status. If employee/branch changed beyond the original lock set, return `40001` to retry. Check start times after waiting using `clock_timestamp()`. Bulk inserts use sorted employee/date order and the exclusion constraint covers concurrent overlap.

Branch-level serialization can queue unrelated mutations in the same branch. Service-role and maintenance SQL that bypasses RPCs or takes locks in a different order is outside the coordination guarantee. Assignment business dates use the transaction start instant. The accepted live suite passed the parallel cases and accepts valid outcomes from either ordering. Exhaustive coverage of controlled multi-session lock-wait interleavings remains outside this acceptance.

## Owner workflow for future authorized reruns

From the repo root, check that the linked project ref is `bxsnyhzcewnzkpcvumlo`. Run the dry run, then apply only after approval and after verifying the pending migration list.

```powershell
Get-Content supabase/.temp/project-ref
npx supabase db push --remote --dry-run
npx supabase db push --remote
```

See the [Phase 3A acceptance record and runbook](PHASE3_ACCEPTANCE.md) for evidence, authenticated tests and cleanup.

## Phase 3B application design

- `/shifts` composes the shift template workspace. It supports branch and active-state selection, code/name search, format and duration checks, create/edit, and activation/deactivation. The edit payload omits branch. Deactivation keeps assigned schedules intact.
- `/schedules` uses a seven-column, horizontally scrollable weekly calendar on desktop web and a day selector with employee groups on narrower web and native screens. It supports date navigation, employee search, status filtering, single assignment, atomic bulk assignment, details, edit, cancellation and validity warnings.
- Both routes use the existing SessionProvider and ProtectedScreen. ADMIN selects any visible branch, including inactive branches for history and eligible cancellation. MANAGER scope is resolved from active branch rows and checked by `phase3_can_manage_branch`. A MANAGER never gets a branch selector. EMPLOYEE cannot enter the management routes. Database RLS and RPC checks are authoritative.
- `src/phase3/service.ts` reads `shifts` and `work_schedules` under SELECT RLS and loads validity results per refresh, with pagination where needed. It combines the existing Phase 2 directory with open assignments effective on Vietnam's business date. Eligible people include active MANAGER and EMPLOYEE records and both employment types. Historical rows still display when a worker ceases to be eligible. If the directory does not expose a name in the current scope, the detail shows the ID already present in the schedule.
- `src/phase3/types.ts` types shifts, schedule status, create/update inputs, bulk entries, snapshots, cancellation metadata and validity results. The service uses the existing Supabase client and Phase 2 employment types.

| User action | Accepted RPC |
| --- | --- |
| Create, update or toggle template | `phase3_shift_create`, `phase3_shift_update`, `phase3_shift_set_active` |
| Create single or bulk schedule | `phase3_work_schedule_create`, `phase3_work_schedule_bulk_create` |
| Edit or cancel future schedule | `phase3_work_schedule_update`, `phase3_work_schedule_cancel` |
| Read upcoming validity warnings | `phase3_list_schedule_validity` |

Date arithmetic treats work dates as date-only strings, starts weeks on Monday, and displays server timestamps in Asia/Ho_Chi_Minh. Note-only and employee-only edits display the stored snapshot and omit snapshot values from the RPC. Shift, branch or date changes require confirmation of recalculation. Cancellation requires a trimmed reason of 1–500 characters. Bulk creation deduplicates employee/date pairs, previews the full batch, requires confirmation and submits at most 200 entries as one request.

Errors map SQLSTATEs to Vietnamese messages for conflicts (23P01), duplicates (23505), invalid or inactive data (23514), scope/authorization (42501), invalid inputs or cutoff times (22023), and concurrent changes (40001). Session and transport failures have separate messages. Bulk errors can identify a submitted employee/date pair through sanitized detail. Network failures with an uncertain write result trigger a refresh and ask the user to check the submitted branch/date before retrying. Mutations have a pending guard and are never retried automatically.

The owner confirmed 15/15 runtime checks, including the weekly schedule on Desktop Web and the daily schedule on iPhone. Android runtime is **NOT TESTED**. Narrow mobile Web acceptance is unconfirmed. Phase 3A locking and concurrency limitations continue to apply. See the [owner runtime results and separate automated verification](PHASE3_ACCEPTANCE.md#phase-3b-owner-runtime-acceptance).

## Phase 3C scope

Employee personal scheduling and dashboard integration are ready for implementation in Phase 3C.
