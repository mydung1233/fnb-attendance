-- Service-role access used by Phase 2 recovery, cleanup, and the server-only
-- employee Edge Function. RLS remains unchanged; no client role privileges are
-- modified here.
grant select, insert, update on table public.profiles to service_role;
grant select, delete on table public.branches to service_role;
grant select on table public.employees to service_role;
grant select, delete on table public.branch_assignments to service_role;
