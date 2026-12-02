# Phase 2 security audit

## Scope

Reviewed the Phase 1/Phase 2 migrations, branch and employee screens, Phase 2 service/access code, `admin-create-employee`, fixture/recovery/cleanup scripts, and local tests. No production write, deployment, password change, fixture creation, or cleanup was performed during this audit.

## Verified locally

| Area | Result | Evidence |
| --- | --- | --- |
| Client uses publishable key only | PASS | `src/lib/supabase.ts`, mobile service functions |
| Admin Edge Function uses server-only key | PASS | `supabase/functions/admin-create-employee/index.ts` |
| Non-ADMIN Edge Function denial | PASS local/live owner evidence | `tests/supabase.phase2.integration.test.ts` |
| Branch/employee uniqueness and coordinate checks | PASS local | migration constraints and `tests/phase2-rules.test.ts` |
| Concurrent assignment invariant | PASS local/live owner evidence | partial unique index and integration test |
| Service-role grants are least privilege | PASS local review | migrations `202612010001` and `202612010003` |
| Production fixture safety | PASS local | `scripts/phase2-safety.cjs` and guarded scripts |
| Inactive branch in security-definer manager scope | FIX PREPARED | migration `202612010004`; staging deployment required |

## Defect identified

The original `has_manager_scope` and `has_active_branch_assignment` helpers did not check `branches.is_active`. Because `list_employee_directory` is `security definer`, its manager scope could continue to expose employee/assignment data for an inactive branch even though direct branch RLS hid the branch. Migration `202612010004_phase2_inactive_branch_directory_guard.sql` adds the active-branch predicate. It is local only and has not been applied anywhere.

## Not verified

- Production database state beyond owner-provided evidence.
- Staging migration/function deployment.
- Full cloud failure-path matrix.
- Expo Go Phase 2 UI acceptance.
- Cleanup behavior against a dedicated staging project.

## Security boundary

The known project ref `bxsnyhzcewnzkpcvumlo` is treated as production. All fixture, recovery, provisioning, acceptance, and cleanup scripts now fail closed unless an explicitly named non-production staging target is supplied.
