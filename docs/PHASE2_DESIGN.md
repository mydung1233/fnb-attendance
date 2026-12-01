# Phase 2 Design — Branch & Employee Management

## Scope

Phase 2 implements branch configuration, employee business metadata, branch assignment, and role-scoped management for `ADMIN`, `MANAGER`, and `EMPLOYEE`.

It does not implement attendance, check-in/check-out, GPS verification, shift scheduling, face verification, liveness detection, timesheets, or notifications.

## Data model decision

The design adds three tables:

- `branches`: branch code, name, address, coordinates, attendance-radius configuration, active state, and timestamps.
- `employees`: business metadata keyed one-to-one by `profiles.id`; employee code, phone, employment type, start date, and active state.
- `branch_assignments`: historical user-to-branch assignments with `assigned_at`/`ended_at`. A partial unique index permits only one current assignment per user while preserving transfer history.

`profiles.full_name` remains the source of truth for names and `auth.users.email` remains the source of truth for email. The directory RPC reads the email server-side from `auth.users`; email is not duplicated in `employees`.

This is slightly more elaborate than putting `branch_id` directly on `employees`, but preserves transfer history and gives future scheduling a stable assignment relation without introducing shift or attendance tables now.

## Permission model

- `ADMIN`: full branch, employee metadata, assignment, and directory access.
- `MANAGER`: read only active branches and employees/assignments in branches currently assigned to that manager. No writes, role changes, or reassignment.
- `EMPLOYEE`: read only the own employee row, own active assignment, and assigned active branch. No writes to business metadata or assignments.
- Anonymous users: no table privileges.

Database policies are the enforcement boundary. UI visibility is only a convenience. Role changes remain protected by the Phase 1 `profiles` grants and policies.

## Account creation

Creating a MANAGER or EMPLOYEE requires Supabase Auth Admin API and therefore belongs in the server-only `admin-create-employee` Edge Function. The function authenticates the caller, verifies the caller's `ADMIN` profile, validates input, creates the Auth user, updates the trigger-created profile role, inserts employee metadata, and rolls back the Auth user on downstream failure where possible. The service key is never included in the mobile bundle.

## Rollout boundary

The SQL migration is local-only until reviewed and explicitly approved. First run `supabase db push --dry-run --remote`; do not apply the migration remotely in this phase of the task.

## Pre-deployment security decisions

- `has_active_branch_assignment` and `has_manager_scope` are `SECURITY DEFINER` helpers used by policies. PostgreSQL still requires the caller to have `EXECUTE` before evaluating a policy, so `authenticated` receives only the required `EXECUTE`; `anon`/`public` are revoked. Both helpers constrain the effective caller to `auth.uid()` to prevent arbitrary-user probing.
- `list_employee_directory`, `admin_assign_user_to_branch`, and the account-creation record RPC use an explicit `search_path`; only intended caller roles receive `EXECUTE`.
- Assignment writes are available only through the guarded admin RPC. It validates active employee/branch state, locks per employee during transfer, and relies on the partial unique index for the one-current-assignment invariant.
- The Edge Function verifies the bearer JWT and caller `profiles.role`, accepts only `MANAGER` or `EMPLOYEE`, validates input, and uses the atomic record RPC. A failed database transaction triggers compensation of only the newly created Auth user; cleanup failure is surfaced for manual handling.
- The service-role key is server-only Edge Function configuration and is never part of Expo/mobile code.

## Implementation status

The local migration, Node/React Native data access layer, protected branch/employee screens, input validation, and an `admin-create-employee` Edge Function draft are present on the Phase 2 branch. The Edge Function is excluded from the Expo TypeScript build because it uses the Deno runtime; it must be checked with the Supabase/Deno toolchain before deployment. Remote deployment, remote migration, live RLS tests, and device acceptance remain pending.
