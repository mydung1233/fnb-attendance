-- Prepare an independently authorized, empty native PostgreSQL 17 fixture.
-- Run with psql -X as the bootstrap superuser. This persists only the adapter
-- and original nine migrations. A failed run requires a fresh fixture target.
\ir phase4b4b.pg17.target.sql
set lock_timeout = '3s';
set statement_timeout = '30s';

do $guard$
begin
  if exists (
    select 1 from pg_roles as r where r.rolname in ('attendance_boundary_owner',
      'anon', 'authenticated', 'service_role', 'authenticator', 'cli_login_postgres',
      'boundary17_fixture_grantor', 'boundary17_fixture_other_login')
  ) or exists (
    select 1 from pg_namespace as n
    where n.nspname in ('auth', 'extensions', 'private', 'supabase_migrations', 'storage')
  ) or exists (select 1 from pg_event_trigger)
    or exists (
      select 1 from pg_depend as d
      where d.deptype = 'n' and d.refclassid = 'pg_namespace'::regclass
        and d.refobjid = 'public'::regnamespace
    ) or not exists (
      select 1 from pg_available_extension_versions as e
      where e.name = 'btree_gist' and e.trusted
    ) then
    raise exception 'NOT RUN: expected an empty dedicated PG17 fixture with trusted btree_gist available';
  end if;
end;
$guard$;

begin;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role authenticator nologin noinherit;
grant authenticated to postgres with admin false, inherit false, set true;
grant anon, authenticated, service_role to authenticator with admin false, inherit false, set true;

set session authorization postgres;
create schema auth;
create schema extensions;
create table auth.users (
  id uuid primary key,
  email text not null unique,
  raw_user_meta_data jsonb not null default '{}'::jsonb
);
create function auth.uid() returns uuid language sql stable set search_path = pg_catalog as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid;
$$;
revoke all on schema auth, extensions from public;
revoke execute on function auth.uid() from public;
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
commit;

-- Explicit allowlist. Phase 4A manages its own transaction.
\ir ../../supabase/migrations/202611300001_phase1_auth.sql
\ir ../../supabase/migrations/202612010001_phase1_fix_service_role_grants.sql
\ir ../../supabase/migrations/202612010002_phase2_branch_employee_management.sql
\ir ../../supabase/migrations/202612010003_phase2_fix_service_role_grants.sql
\ir ../../supabase/migrations/202612010004_phase2_inactive_branch_directory_guard.sql
\ir ../../supabase/migrations/202612010005_phase2_employee_update_rpc.sql
\ir ../../supabase/migrations/202612020001_phase2_branch_location_network_config.sql
\ir ../../supabase/migrations/202612020002_phase3_shift_scheduling.sql
\ir ../../supabase/migrations/202612040001_phase4a_attendance.sql
reset session authorization;
