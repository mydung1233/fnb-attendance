-- OWNER REVIEW ONLY. Requires separate approval and independent confirmation of
-- fnb-attendance-dev (bxsnyhzcewnzkpcvumlo). The SQL session cannot attest the project ref.
-- Use an owner-controlled connection and review output privately. No function
-- bodies, job commands, user identifiers, nonce material, or credentials are returned.
begin transaction read only;
-- Capture inherited session settings before the preflight's local overrides.
select current_setting('lock_timeout') as original_lock_timeout,
  current_setting('statement_timeout') as original_statement_timeout,
  current_setting('idle_in_transaction_session_timeout') as original_idle_in_transaction_timeout,
  current_setting('transaction_timeout', true) as original_transaction_timeout_if_supported;
set local lock_timeout = '2s';
set local statement_timeout = '10s';
set local idle_in_transaction_session_timeout = '15s';
set local search_path = pg_catalog, pg_temp;
select current_setting('lock_timeout') as preflight_local_lock_timeout,
  current_setting('statement_timeout') as preflight_local_statement_timeout,
  current_setting('idle_in_transaction_session_timeout') as preflight_local_idle_in_transaction_timeout,
  current_setting('transaction_timeout', true) as effective_transaction_timeout_if_supported;

-- Run this evidence collection separately on the SQL Editor and the actual
-- CLI migration connection path. Record the channel outside SQL. Matching SQL
-- Editor identities cannot establish the CLI login or effective principal.
select current_database() as database_name, current_user as migration_principal,
  session_user as login_principal, current_setting('server_version_num') as server_version_num,
  current_setting('transaction_read_only') as read_only,
  has_schema_privilege(current_user, 'private', 'USAGE') as private_usage,
  has_schema_privilege(current_user, 'private', 'CREATE') as private_create,
  quote_nullable(current_setting('createrole_self_grant', true)) as creator_self_grant_display,
  current_setting('createrole_self_grant', true) is null as creator_self_grant_is_null,
  current_setting('createrole_self_grant', true) is not distinct from '' as creator_self_grant_is_empty;
select oid as bootstrap_oid, rolname as bootstrap_identity, rolsuper as bootstrap_is_superuser
from pg_roles where oid = 10;
select rolname, rolsuper, rolcreaterole, rolcanlogin, rolinherit, rolbypassrls, rolcreatedb, rolreplication
from pg_roles where rolname in (current_user, session_user, 'postgres', 'cli_login_postgres', 'attendance_boundary_owner',
  'anon', 'authenticated', 'service_role', 'authenticator') order by rolname;
-- Use JSON key extraction for membership options absent on PostgreSQL 15.
select r.rolname as granted_role, m.rolname as member, g.rolname as grantor, a.admin_option,
  to_jsonb(a)->>'inherit_option' as inherit_option, to_jsonb(a)->>'set_option' as set_option
from pg_auth_members a join pg_roles r on r.oid = a.roleid
join pg_roles m on m.oid = a.member join pg_roles g on g.oid = a.grantor
where r.rolname in ('attendance_boundary_owner', 'postgres', current_user, session_user,
    'cli_login_postgres', 'anon', 'authenticated', 'service_role', 'authenticator')
  or m.rolname in ('attendance_boundary_owner', 'postgres', current_user, session_user,
    'cli_login_postgres', 'anon', 'authenticated', 'service_role', 'authenticator')
order by 1, 2, 3;

select candidate.rolname as principal, candidate.rolcanlogin as can_login,
  pg_has_role(candidate.oid, trusted.oid, 'USAGE') as inherits_creator_rights,
  case when current_setting('server_version_num')::integer >= 160000
    then pg_has_role(candidate.oid, trusted.oid, 'SET')
    else pg_has_role(candidate.oid, trusted.oid, 'MEMBER') end as can_assume_creator,
  pg_has_role(candidate.oid, trusted.oid, 'MEMBER WITH ADMIN OPTION') as can_administer_creator
from pg_roles candidate cross join pg_roles trusted
where trusted.rolname = 'postgres' and candidate.oid <> trusted.oid
  and (pg_has_role(candidate.oid, trusted.oid, 'MEMBER')
    or pg_has_role(candidate.oid, trusted.oid, 'MEMBER WITH ADMIN OPTION'))
order by 1;

-- Show transitive assumption separately from automatic inheritance. PG16+
-- follows SET options, while PG15 uses membership for SET ROLE.
select root.rolname as app_role, target.rolname as reachable_role,
  pg_has_role(root.oid, target.oid, 'USAGE') as inherited_now,
  case when current_setting('server_version_num')::integer >= 160000
    then pg_has_role(root.oid, target.oid, 'SET')
    else pg_has_role(root.oid, target.oid, 'MEMBER') end as can_set_role
from pg_roles root cross join pg_roles target
where root.rolname in ('anon','authenticated','service_role','authenticator') and root.oid <> target.oid
  and (pg_has_role(root.oid, target.oid, 'USAGE') or
    case when current_setting('server_version_num')::integer >= 160000
      then pg_has_role(root.oid, target.oid, 'SET')
      else pg_has_role(root.oid, target.oid, 'MEMBER') end)
order by 1, 2;

with expected(version, migration_name) as (
  values ('202611300001', 'phase1_auth'),
    ('202612010001', 'phase1_fix_service_role_grants'),
    ('202612010002', 'phase2_branch_employee_management'),
    ('202612010003', 'phase2_fix_service_role_grants'),
    ('202612010004', 'phase2_inactive_branch_directory_guard'),
    ('202612010005', 'phase2_employee_update_rpc'),
    ('202612020001', 'phase2_branch_location_network_config'),
    ('202612020002', 'phase3_shift_scheduling'),
    ('202612040001', 'phase4a_attendance')
), actual as (
  select version, to_jsonb(m)->>'name' as migration_name from supabase_migrations.schema_migrations m
)
select coalesce(e.version, a.version) as full_version, e.migration_name as expected_name,
  a.migration_name as recorded_name, e.version is not null and a.version is not null as version_matches,
  e.migration_name = a.migration_name as name_matches_if_recorded
from expected e full join actual a using (version) order by 1;

-- Print one cell per row so wide screenshots cannot obscure authenticator.
select p.oid::regprocedure::text as rpc, r.rolname,
  has_function_privilege(r.oid, p.oid, 'EXECUTE') as effective_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace cross join pg_roles r
where n.nspname = 'public' and p.proname in ('phase3_work_schedule_update','phase3_work_schedule_cancel')
  and r.rolname in ('anon','authenticated','service_role','authenticator')
order by 1, 2;

-- Table/column ACLs, ownership, RLS, and effective ACLs on the pre-cutover tables.
with targets as (
  select c.*, n.nspname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where (n.nspname = 'private' and c.relname ~ '^attendance_' and c.relkind in ('r','S'))
     or (n.nspname = 'public' and c.relname in
       ('attendance_sessions','profiles','employees','branches','branch_assignments','work_schedules'))
)
select format('%I.%I', c.nspname, c.relname) as relation, c.relowner::regrole as owner,
  c.relrowsecurity as rls, c.relforcerowsecurity as forced_rls, c.relacl as direct_acl,
  has_table_privilege(current_user, c.oid, 'SELECT') as migration_can_read,
  array(select a.attname || '=' || a.attacl::text from pg_attribute a
    where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attacl is not null) as column_acls
from targets c where c.relkind = 'r' order by 1;

select r.rolname, format('%I.%I', n.nspname, c.relname) as relation,
  has_any_column_privilege(r.oid, c.oid, 'SELECT') as can_read,
  has_table_privilege(r.oid, c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    or has_any_column_privilege(r.oid, c.oid, 'INSERT,UPDATE,REFERENCES') as can_mutate_or_attach
from pg_roles r cross join pg_class c join pg_namespace n on n.oid = c.relnamespace
where r.rolname in ('anon','authenticated','service_role','authenticator')
  and c.relkind = 'r' and ((n.nspname = 'private' and c.relname ~ '^attendance_')
    or (n.nspname = 'public' and c.relname = 'attendance_sessions'))
order by 1, 2;

select defaclrole::regrole as owner, coalesce(n.nspname, '<global>') as schema_name, defaclobjtype, defaclacl
from pg_default_acl d left join pg_namespace n on n.oid = d.defaclnamespace
where n.nspname in ('public','private') or d.defaclnamespace = 0 order by 1, 2, 3;
select current_setting('pgrst.db_schemas', true) as exposed_schemas_if_visible,
  to_regclass('cron.job') is not null as cron_catalog_present;

-- F03: candidate inventory across non-system schemas, including differently
-- named definer routines. Body-text hits are indicators, never a proof of reachability.
select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as identity_arguments,
  p.proowner::regrole as owner, p.prosecdef as security_definer, p.proacl as direct_acl,
  p.prosrc ~* '\m(attendance_submit|attendance_close_overdue|attendance_sessions|attendance_requests|attendance_challenges|attendance_verification_results|attendance_session_audit|attendance_provider_transactions|attendance_policy_versions|attendance_trusted_verifiers|attendance_security_control)\M' as attendance_text_hit,
  array(select r.rolname::text from pg_roles r
    where r.rolname in ('anon','authenticated','service_role','authenticator')
      and has_function_privilege(r.oid, p.oid, 'EXECUTE')
      and has_schema_privilege(r.oid, n.oid, 'USAGE') order by r.rolname) as effective_app_callers
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname not in ('pg_catalog','information_schema') and n.nspname !~ '^pg_(temp|toast)'
  and p.prokind in ('f','p')
  and (p.prosecdef or p.proname ~ '^attendance_' or p.prosrc ~* '\mattendance_\w*'
    or exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid
      and ((d.refclassid = 'pg_proc'::regclass and d.refobjid in (
        to_regprocedure('public.attendance_submit(uuid,uuid,uuid,text,bytea,bytea)'),
        to_regprocedure('public.attendance_close_overdue(uuid)')))
      or (d.refclassid = 'pg_class'::regclass and d.refobjid = 'public.attendance_sessions'::regclass))))
order by 1, 2, 3;

select pg_describe_object(d.classid, d.objid, d.objsubid) as dependent, d.deptype,
  pg_describe_object(d.refclassid, d.refobjid, d.refobjsubid) as referenced
from pg_depend d
where (d.refclassid = 'pg_proc'::regclass and d.refobjid in (
  to_regprocedure('public.attendance_submit(uuid,uuid,uuid,text,bytea,bytea)'),
  to_regprocedure('public.attendance_close_overdue(uuid)')))
  or (d.refclassid = 'pg_class'::regclass and d.refobjid in (
    select c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public','private') and c.relname ~ '^attendance_'))
order by 3, 1;

select t.tgrelid::regclass as relation, t.tgname, t.tgenabled, t.tgfoid::regprocedure as handler
from pg_trigger t join pg_proc p on p.oid = t.tgfoid
where not t.tgisinternal and (p.prosrc ~* '\mattendance_\w*' or t.tgname ~ '^attendance_'
  or t.tgrelid in ('public.profiles'::regclass,'public.employees'::regclass,'public.branches'::regclass,
    'public.branch_assignments'::regclass,'public.work_schedules'::regclass))
order by 1, 2;

-- Counts only. Legacy inventory is valid before 4B.4B.
select outcome, count(*) from private.attendance_requests group by outcome order by outcome;
select count(*) as challenges,
  count(*) filter (where c.consumed_at is not null) as consumed,
  count(*) filter (where c.consumed_at is null and c.expires_at <= statement_timestamp()) as expired_unconsumed,
  count(*) filter (where r.outcome = 'PENDING' and c.consumed_at is null and c.expires_at > statement_timestamp()) as live_pending,
  count(*) filter (where (r.outcome = 'PENDING') <> (c.consumed_at is null)) as inconsistent_consumption
from private.attendance_challenges c join private.attendance_requests r on r.id = c.request_id;

select count(*) as pending_without_challenge from private.attendance_requests r
where r.outcome = 'PENDING' and not exists (
  select 1 from private.attendance_challenges c where c.request_id = r.id
);
select factor, count(*) from private.attendance_trusted_verifiers group by factor order by factor;
select state, count(*) from public.attendance_sessions group by state order by state;

-- F05-R2: measure the actual rewrite targets. Do not infer remaining disk
-- headroom or rewrite duration from current sizes alone.
with rewrite_targets(relation) as (
  values ('public.profiles'::regclass), ('public.employees'::regclass),
    ('public.branches'::regclass), ('public.branch_assignments'::regclass),
    ('public.work_schedules'::regclass)
)
select relation::text as relation, pg_table_size(relation) as table_bytes,
  pg_total_relation_size(relation) as total_relation_bytes
from rewrite_targets order by 1;

-- Only relations touched by 4B.4B and sessions holding or waiting for locks on
-- them. PIDs are ephemeral lock-correlation IDs. No query text or client data.
with targets(relation) as (
  values ('public.profiles'::regclass), ('public.employees'::regclass),
    ('public.branches'::regclass), ('public.branch_assignments'::regclass),
    ('public.work_schedules'::regclass), ('private.attendance_challenges'::regclass),
    ('private.attendance_trusted_verifiers'::regclass), ('private.attendance_policy_versions'::regclass)
), target_locks as materialized (
  select l.relation, l.pid, l.mode, l.granted, l.waitstart
  from pg_locks l join targets t on t.relation = l.relation
  where l.database = (select oid from pg_database where datname = current_database())
    and l.locktype = 'relation' and l.pid is distinct from pg_backend_pid()
), blockers as materialized (
  select distinct b.pid from target_locks l cross join lateral unnest(pg_blocking_pids(l.pid)) b(pid)
  where not l.granted and l.pid is not null
)
select l.relation::regclass::text as relation, l.pid as session_pid, l.mode, l.granted,
  statement_timestamp() - l.waitstart as lock_wait_age,
  case when l.pid is not null and not l.granted then pg_blocking_pids(l.pid) end as blocking_pids,
  a.state, statement_timestamp() - a.xact_start as transaction_age, a.wait_event_type, a.wait_event
from target_locks l left join pg_stat_activity a on a.pid = l.pid
union all
select null, b.pid, 'blocker activity', null, null, null,
  a.state, statement_timestamp() - a.xact_start, a.wait_event_type, a.wait_event
from blockers b left join pg_stat_activity a on a.pid = b.pid
order by 1 nulls last, 2 nulls last;

-- Report visibility explicitly. A null field or missing activity row can
-- reflect restricted access, a finished session, or a prepared transaction.
select current_setting('track_activities', true) as track_activities,
  pg_has_role(current_user, 'pg_read_all_stats', 'USAGE') as has_read_all_stats,
  statement_timestamp() as observed_at;

-- Exact counts can scan large tables and may reach the statement timeout.
-- Keep them after size/lock inventory. Do not raise timeouts to force a result.
select 'public.profiles' as relation, count(*) as rows from public.profiles
union all select 'public.employees', count(*) from public.employees
union all select 'public.branches', count(*) from public.branches
union all select 'public.branch_assignments', count(*) from public.branch_assignments
union all select 'public.work_schedules', count(*) from public.work_schedules;

-- Interpretation (point-in-time only):
-- * If size, row count, or scan time exceeds the approved rehearsal envelope,
--   or rewrite/WAL headroom cannot be substantiated, stop for an operator plan.
-- * If a target has a waiter, blocker, prepared lock, or long/idle transaction
--   holding a lock, defer until reviewed and cleared. Do not cancel sessions.
-- * Hidden metadata, permission errors, timeouts, and missing activity for a
--   reported lock are unresolved, not evidence of an idle database.
-- * Empty results cannot guarantee future lock acquisition or rewrite success.

-- If cron.job exists, the authorized operator must separately review all jobs.
-- Use this projection in a separately approved READ ONLY transaction, only if
-- the role can read the catalog. The original command may contain secrets.
-- select jobid, active, command ~* 'attendance|close_overdue' as candidate
-- from cron.job order by jobid;

rollback;
