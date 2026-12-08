-- Disposable PostgreSQL 17 only. Run as the cluster bootstrap superuser.
-- Prepare the original nine migrations with phase4b4b.pg17.prepare.sql first.
\ir phase4b4b.pg17.target.sql

begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
set local lc_messages = 'C';
-- The Phase 4A freshness include checks data only. The PG17 target is attested above.
do $prerequisites$
begin
  if exists (
    select 1 from pg_roles as r where r.rolname in ('attendance_boundary_owner',
      'cli_login_postgres', 'boundary17_fixture_grantor', 'boundary17_fixture_other_login')
  ) or exists (select 1 from pg_event_trigger)
    or to_regnamespace('boundary_fixture_pg17') is not null
    or to_regnamespace('boundary_fixture_pg17_hooks') is not null
    or to_regclass('private.attendance_security_control') is not null
    or to_regclass('private.attendance_context_version_seq') is not null
    or exists (
      select 1 from pg_attribute as a where not a.attisdropped
        and (a.attname = 'attendance_context_version'
          or (a.attname = 'protocol_version' and a.attrelid = to_regclass('private.attendance_challenges')))
    ) or exists (
      select 1 from pg_proc as p where p.proname in ('attendance_version_context_row',
        'attendance_protect_challenge', 'attendance_advance_policy_epoch')
    ) then
    raise exception 'NOT RUN: pre-cutover fixture required without boundary or fault injection objects';
  end if;

  if (select count(*) from pg_roles as r
    where r.rolname in ('anon', 'authenticated', 'service_role', 'authenticator')
      and not (r.rolsuper or r.rolcreaterole or r.rolcanlogin)
      and r.rolbypassrls = (r.rolname = 'service_role')) <> 4 then
    raise exception 'NOT RUN: expected native application fixture roles';
  end if;

  if not exists (
    select 1 from pg_namespace as n where n.nspname = 'private' and n.nspowner = 'postgres'::regrole
      and not exists (
        select 1 from aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) as a
        where a.grantee <> n.nspowner
      )
  ) or not has_schema_privilege('postgres', 'private', 'USAGE WITH GRANT OPTION')
    or not has_schema_privilege('postgres', 'private', 'CREATE WITH GRANT OPTION')
    or not has_schema_privilege('postgres', 'auth', 'USAGE')
    or not has_table_privilege('postgres', 'auth.users', 'INSERT')
    or not pg_has_role('postgres', 'authenticated', 'SET')
    or not pg_has_role('authenticator', 'anon', 'SET')
    or not pg_has_role('authenticator', 'authenticated', 'SET')
    or not pg_has_role('authenticator', 'service_role', 'SET')
    or not has_function_privilege('authenticated', 'auth.uid()', 'EXECUTE')
    or not has_table_privilege('authenticated', 'public.branches', 'UPDATE')
    or not has_table_privilege('authenticated', 'public.work_schedules', 'SELECT')
    or not has_function_privilege('authenticated', 'public.phase3_work_schedule_create(uuid,uuid,uuid,date,text)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.phase3_work_schedule_cancel(uuid,text)', 'EXECUTE')
    or not exists (select 1 from pg_extension as e where e.extname = 'btree_gist'
      and e.extnamespace = 'extensions'::regnamespace) then
    raise exception 'NOT RUN: native ownership, Auth adapter, extension or application access prerequisites are missing';
  end if;

  if exists (
    select 1 from (values
      ('public.profiles'), ('public.employees'), ('public.branches'), ('public.branch_assignments'),
      ('public.shifts'), ('public.work_schedules'), ('public.attendance_sessions'),
      ('private.attendance_policy_versions'), ('private.attendance_requests'), ('private.attendance_challenges'),
      ('private.attendance_trusted_verifiers'), ('private.attendance_provider_transactions'),
      ('private.attendance_verification_results'), ('private.attendance_session_audit')
    ) as expected(relation)
    left join pg_class as c on c.oid = to_regclass(expected.relation)
    where c.relowner is distinct from 'postgres'::regrole::oid
  ) or exists (
    select 1 from (values
      ('public.attendance_submit(uuid,uuid,uuid,text,bytea,bytea)', 'service_role'),
      ('public.attendance_close_overdue(uuid)', 'service_role'),
      ('public.attendance_read_requests(timestamptz,integer)', 'authenticated'),
      ('public.attendance_read_session_audit(uuid)', 'authenticated')
    ) as expected(signature, executor)
    left join pg_proc as p on p.oid = to_regprocedure(expected.signature)
    cross join pg_roles as r
    where r.rolname in ('anon', 'authenticated', 'service_role', 'authenticator')
      and (p.proowner is distinct from 'postgres'::regrole::oid
        or has_function_privilege(r.oid, p.oid, 'EXECUTE') is distinct from (r.rolname = expected.executor))
  ) then
    raise exception 'NOT RUN: original migration ownership or legacy attendance RPC contract is missing';
  end if;
end;
$prerequisites$;
\ir phase4a.fresh.sql
create role cli_login_postgres login noinherit;
create role boundary17_fixture_grantor nologin noinherit;
create role boundary17_fixture_other_login login noinherit;

-- The cluster is disposable and must be quiescent. Compare complete
-- membership and ownership inventories, as well as the exact legacy ACLs.
create temp table boundary17_baseline (
  memberships text[], ownership text[], private_acl aclitem[], submit_acl aclitem[], overdue_acl aclitem[]
);

create function pg_temp.assert_ownership(ok boolean, detail text)
returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception '%', detail; end if;
end;
$$;
create function pg_temp.original_boundary()
returns boolean language sql as $$
  select current_user = session_user
    and exists (select 1 from pg_roles as r where r.oid = 10 and r.rolname = current_user)
    and not exists (select 1 from pg_roles where rolname = 'attendance_boundary_owner')
    and to_regclass('private.attendance_security_control') is null
    and to_regclass('private.attendance_context_version_seq') is null
    and to_regprocedure('private.attendance_version_context_row()') is null
    and to_regprocedure('private.attendance_protect_challenge()') is null
    and to_regprocedure('private.attendance_advance_policy_epoch()') is null
    and not exists (select 1 from pg_attribute where attname = 'attendance_context_version'
      and not attisdropped and attrelid in ('public.profiles'::regclass, 'public.employees'::regclass,
        'public.branches'::regclass, 'public.branch_assignments'::regclass, 'public.work_schedules'::regclass))
    and to_regprocedure('public.attendance_submit(uuid,uuid,uuid,text,bytea,bytea)') is not null
    and has_function_privilege('service_role', 'public.attendance_close_overdue(uuid)', 'EXECUTE')
    and has_function_privilege('service_role', 'public.attendance_submit(uuid,uuid,uuid,text,bytea,bytea)', 'EXECUTE')
    and exists (
      select 1 from pg_temp.boundary17_baseline b
      where b.memberships = array(select m::text from pg_auth_members m order by m.oid)
        and b.ownership = array(select d::text from pg_shdepend d where d.deptype = 'o' order by d::text)
        and b.private_acl is not distinct from (select nspacl from pg_namespace where nspname = 'private')
        and b.submit_acl is not distinct from (select proacl from pg_proc
          where oid = to_regprocedure('public.attendance_submit(uuid,uuid,uuid,text,bytea,bytea)'))
        and b.overdue_acl is not distinct from (select proacl from pg_proc
          where oid = to_regprocedure('public.attendance_close_overdue(uuid)'))
    )
$$;

create function pg_temp.expected_bootstrap_membership()
returns boolean language sql as $$
  select count(*) = 1 and coalesce(bool_and(m.roleid = owner.oid and m.member = 'postgres'::regrole
    and m.grantor = 10 and m.admin_option and not m.inherit_option and not m.set_option), false)
  from pg_roles owner join pg_auth_members m on m.roleid = owner.oid or m.member = owner.oid
  where owner.rolname = 'attendance_boundary_owner'
$$;

-- Fixture-only fault injection after the membership setup. A bootstrap-owned
-- event trigger runs at ownership transfer and can simulate platform ACL drift.
create schema boundary_fixture_pg17_hooks;
create function boundary_fixture_pg17_hooks.inject_ownership_drift()
returns event_trigger language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  -- Fire drift only after the last ownership transfer or schema CREATE revoke.
  if not exists (select 1 from pg_proc p join pg_roles r on r.oid = p.proowner
    where p.oid = to_regprocedure('private.attendance_advance_policy_epoch()')
      and r.rolname = 'attendance_boundary_owner') then
    return;
  end if;
  if tg_tag = 'REVOKE' then
    if current_setting('phase4b4b_fixture.ownership_drift', true) = 'create' then
      grant create on schema private to attendance_boundary_owner;
    end if;
    return;
  end if;
  case current_setting('phase4b4b_fixture.ownership_drift', true)
    when 'extra' then
      grant attendance_boundary_owner to authenticated with admin false, inherit false, set false;
    when 'set' then
      grant attendance_boundary_owner to postgres with admin true, inherit false, set true;
    when 'inherit' then
      grant attendance_boundary_owner to postgres with admin true, inherit true, set false;
    when 'outgoing' then
      grant anon to attendance_boundary_owner with admin false, inherit false, set false;
    else null;
  end case;
end;
$$;
create event trigger boundary17_fixture_drift on ddl_command_end
  when tag in ('ALTER FUNCTION', 'REVOKE') execute function boundary_fixture_pg17_hooks.inject_ownership_drift();

insert into pg_temp.boundary17_baseline
select array(select m::text from pg_auth_members m order by m.oid),
  array(select d::text from pg_shdepend d where d.deptype = 'o' order by d::text),
  (select nspacl from pg_namespace where nspname = 'private'),
  (select proacl from pg_proc where oid = 'public.attendance_submit(uuid,uuid,uuid,text,bytea,bytea)'::regprocedure),
  (select proacl from pg_proc where oid = 'public.attendance_close_overdue(uuid)'::regprocedure);
select pg_temp.assert_ownership(pg_temp.original_boundary(), 'fixture must start before cutover');

savepoint unsupported_principal;
-- Effective bootstrap superuser on PG17 is deliberately unsupported.
\set ON_ERROR_STOP off
\ir ../../docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql
\set failure_code :SQLSTATE
\set failure_message :LAST_ERROR_MESSAGE
\set ON_ERROR_STOP on
rollback to savepoint unsupported_principal;
select pg_temp.assert_ownership(:'failure_code' = 'P0001' and :'failure_message' = 'Unsupported attendance migration principal or PostgreSQL version'
  and pg_temp.original_boundary(), 'unsupported_principal atomic rollback');

savepoint unexpected_self_grant;
set session authorization postgres;
set local createrole_self_grant = 'inherit';
\set ON_ERROR_STOP off
\ir ../../docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql
\set failure_code :SQLSTATE
\set failure_message :LAST_ERROR_MESSAGE
\set ON_ERROR_STOP on
rollback to savepoint unexpected_self_grant;
select pg_temp.assert_ownership(:'failure_code' = 'P0001' and :'failure_message' = 'Unsupported attendance hosted creator connection, bootstrap identity, or self-grant setting'
  and pg_temp.original_boundary(), 'unexpected_self_grant atomic rollback');

savepoint unexpected_extra;
set local phase4b4b_fixture.ownership_drift = 'extra';
set session authorization postgres;
set local createrole_self_grant = '';
\set ON_ERROR_STOP off
\ir ../../docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql
\set failure_code :SQLSTATE
\set failure_message :LAST_ERROR_MESSAGE
\set ON_ERROR_STOP on
rollback to savepoint unexpected_extra;
select pg_temp.assert_ownership(:'failure_code' = 'P0001' and :'failure_message' = 'Unexpected final attendance boundary membership'
  and pg_temp.original_boundary(), 'unexpected_extra atomic rollback');

savepoint unexpected_set;
set local phase4b4b_fixture.ownership_drift = 'set';
set session authorization postgres;
set local createrole_self_grant = '';
\set ON_ERROR_STOP off
\ir ../../docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql
\set failure_code :SQLSTATE
\set failure_message :LAST_ERROR_MESSAGE
\set ON_ERROR_STOP on
rollback to savepoint unexpected_set;
select pg_temp.assert_ownership(:'failure_code' = 'P0001' and :'failure_message' = 'Unexpected final attendance boundary membership'
  and pg_temp.original_boundary(), 'unexpected_set atomic rollback');

savepoint unexpected_inherit;
set local phase4b4b_fixture.ownership_drift = 'inherit';
set session authorization postgres;
set local createrole_self_grant = '';
\set ON_ERROR_STOP off
\ir ../../docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql
\set failure_code :SQLSTATE
\set failure_message :LAST_ERROR_MESSAGE
\set ON_ERROR_STOP on
rollback to savepoint unexpected_inherit;
select pg_temp.assert_ownership(:'failure_code' = 'P0001' and :'failure_message' = 'Unexpected final attendance boundary membership'
  and pg_temp.original_boundary(), 'unexpected_inherit atomic rollback');

savepoint late_routine_assertion;
create schema boundary_fixture_pg17;
create function boundary_fixture_pg17.attendance_fixture_unexpected() returns integer language sql as 'select 1';
set session authorization postgres;
set local createrole_self_grant = '';
\set ON_ERROR_STOP off
\ir ../../docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql
\set failure_code :SQLSTATE
\set failure_message :LAST_ERROR_MESSAGE
\set ON_ERROR_STOP on
rollback to savepoint late_routine_assertion;
select pg_temp.assert_ownership(:'failure_code' = 'P0001' and :'failure_message' = 'Unexpected attendance function or overload'
  and pg_temp.original_boundary(), 'late_routine_assertion atomic rollback');

savepoint unexpected_outgoing;
set local phase4b4b_fixture.ownership_drift = 'outgoing';
set session authorization postgres;
set local createrole_self_grant = '';
\set ON_ERROR_STOP off
\ir ../../docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql
\set failure_code :SQLSTATE
\set failure_message :LAST_ERROR_MESSAGE
\set ON_ERROR_STOP on
rollback to savepoint unexpected_outgoing;
select pg_temp.assert_ownership(:'failure_code' = 'P0001' and :'failure_message' = 'Unexpected final attendance boundary membership'
  and pg_temp.original_boundary(), 'unexpected_outgoing atomic rollback');

savepoint retained_create;
set local phase4b4b_fixture.ownership_drift = 'create';
set session authorization postgres;
set local createrole_self_grant = '';
\set ON_ERROR_STOP off
\ir ../../docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql
\set failure_code :SQLSTATE
\set failure_message :LAST_ERROR_MESSAGE
\set ON_ERROR_STOP on
rollback to savepoint retained_create;
select pg_temp.assert_ownership(:'failure_code' = 'P0001' and :'failure_message' = 'Attendance boundary owner has unexpected attributes or schema privileges'
  and pg_temp.original_boundary(), 'retained_create atomic rollback');

savepoint cli_incorrect_grantor;
grant postgres to boundary17_fixture_grantor with admin true, inherit false, set false;
grant postgres to cli_login_postgres with admin false, inherit false, set true granted by boundary17_fixture_grantor;
select pg_temp.assert_ownership((
  select count(*) = 1 and bool_and(m.grantor = 'boundary17_fixture_grantor'::regrole
    and m.set_option and not m.inherit_option and not m.admin_option)
  from pg_auth_members m where m.roleid = 'postgres'::regrole and m.member = 'cli_login_postgres'::regrole
), 'fixture must have only the wrong-grantor SET option');
set session authorization cli_login_postgres;
set role postgres;
set local createrole_self_grant = '';
\set ON_ERROR_STOP off
\ir ../../docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql
\set failure_code :SQLSTATE
\set failure_message :LAST_ERROR_MESSAGE
\set ON_ERROR_STOP on
rollback to savepoint cli_incorrect_grantor;
select pg_temp.assert_ownership(:'failure_code' = 'P0001' and :'failure_message' = 'Unsupported attendance hosted creator connection, bootstrap identity, or self-grant setting'
  and pg_temp.original_boundary(), 'cli_incorrect_grantor atomic rollback');

savepoint cli_duplicate_grantor;
grant postgres to cli_login_postgres with admin false, inherit false, set true;
grant postgres to boundary17_fixture_grantor with admin true, inherit false, set false;
grant postgres to cli_login_postgres with admin false, inherit false, set true granted by boundary17_fixture_grantor;
select pg_temp.assert_ownership((
  select count(*) = 2 and count(*) filter (where m.grantor = 10) = 1
    and bool_and(m.set_option and not m.inherit_option and not m.admin_option)
  from pg_auth_members m where m.roleid = 'postgres'::regrole and m.member = 'cli_login_postgres'::regrole
), 'fixture must contain both direct grantor rows');
set session authorization cli_login_postgres;
set role postgres;
set local createrole_self_grant = '';
\set ON_ERROR_STOP off
\ir ../../docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql
\set failure_code :SQLSTATE
\set failure_message :LAST_ERROR_MESSAGE
\set ON_ERROR_STOP on
rollback to savepoint cli_duplicate_grantor;
select pg_temp.assert_ownership(:'failure_code' = 'P0001' and :'failure_message' = 'Unsupported attendance hosted creator connection, bootstrap identity, or self-grant setting'
  and pg_temp.original_boundary(), 'cli_duplicate_grantor atomic rollback');

savepoint cli_excess_attributes;
grant postgres to cli_login_postgres with admin false, inherit false, set true;
alter role cli_login_postgres createdb;
set session authorization cli_login_postgres;
set role postgres;
set local createrole_self_grant = '';
\set ON_ERROR_STOP off
\ir ../../docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql
\set failure_code :SQLSTATE
\set failure_message :LAST_ERROR_MESSAGE
\set ON_ERROR_STOP on
rollback to savepoint cli_excess_attributes;
select pg_temp.assert_ownership(:'failure_code' = 'P0001' and :'failure_message' = 'Unsupported attendance hosted creator connection, bootstrap identity, or self-grant setting'
  and pg_temp.original_boundary(), 'cli_excess_attributes atomic rollback');

savepoint unsupported_cli_login;
grant postgres to boundary17_fixture_other_login with admin false, inherit false, set true;
set session authorization boundary17_fixture_other_login;
set role postgres;
set local createrole_self_grant = '';
\set ON_ERROR_STOP off
\ir ../../docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql
\set failure_code :SQLSTATE
\set failure_message :LAST_ERROR_MESSAGE
\set ON_ERROR_STOP on
rollback to savepoint unsupported_cli_login;
select pg_temp.assert_ownership(:'failure_code' = 'P0001' and :'failure_message' = 'Unsupported attendance hosted creator connection, bootstrap identity, or self-grant setting'
  and pg_temp.original_boundary(), 'unsupported_cli_login atomic rollback');

-- Positive direct postgres path, independently rolled back before the CLI case.
savepoint positive_direct_postgres;
set session authorization postgres;
set local createrole_self_grant = '';
\ir ../../docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql
reset session authorization;
select pg_temp.assert_ownership(pg_temp.expected_bootstrap_membership()
  and to_regprocedure('public.attendance_submit(uuid,uuid,uuid,text,bytea,bytea)') is null
  and not has_schema_privilege('attendance_boundary_owner', 'private', 'CREATE'),
  'direct postgres applies and cleans up temporary access');
rollback to savepoint positive_direct_postgres;
select pg_temp.assert_ownership(pg_temp.original_boundary(), 'direct postgres fixture rollback');

-- Positive CLI path. The session login and effective creator differ.
savepoint positive_cli_postgres;
grant postgres to cli_login_postgres with admin false, inherit false, set true;
set session authorization cli_login_postgres;
set role postgres;
set local createrole_self_grant = '';
\ir ../../docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql
reset role;
reset session authorization;

select pg_temp.assert_ownership(pg_temp.expected_bootstrap_membership(), 'only the bootstrap administrative grant may remain');
select pg_temp.assert_ownership(not pg_has_role('postgres', 'attendance_boundary_owner', 'SET')
  and not pg_has_role('postgres', 'attendance_boundary_owner', 'USAGE')
  and not has_schema_privilege('attendance_boundary_owner', 'private', 'CREATE')
  and has_schema_privilege('attendance_boundary_owner', 'private', 'USAGE')
  and not has_table_privilege('attendance_boundary_owner', 'public.profiles', 'SELECT,INSERT,UPDATE,DELETE,MAINTAIN'),
  'temporary SET and CREATE removed and owner has no profile table privileges');
select pg_temp.assert_ownership(not exists (
  select 1 from pg_roles r where r.rolname in ('anon','authenticated','service_role','authenticator')
    and (pg_has_role(r.oid, 'attendance_boundary_owner', 'MEMBER')
      or pg_has_role(r.oid, 'attendance_boundary_owner', 'MEMBER WITH ADMIN OPTION'))
), 'runtime roles cannot assume or administer the owner');
select pg_temp.assert_ownership((
  select count(*) = 5 from pg_shdepend
  where refclassid = 'pg_authid'::regclass and refobjid = 'attendance_boundary_owner'::regrole and deptype = 'o'
), 'exactly five objects transferred');

-- CREATE ROLE and role-membership changes do not fire DDL event triggers.
-- An alternate grantor needs its own ADMIN grant, so it cannot be the only
-- relevant row. Test the exact catalog predicate separately on supported DDL.
savepoint scoped_bootstrap_grantor;
grant attendance_boundary_owner to boundary17_fixture_grantor with admin true, inherit false, set false;
grant attendance_boundary_owner to postgres with admin true, inherit false, set false
  granted by boundary17_fixture_grantor;
select pg_temp.assert_ownership(not pg_temp.expected_bootstrap_membership() and exists (
  select 1 from pg_auth_members m where m.roleid = 'attendance_boundary_owner'::regrole
    and m.member = 'postgres'::regrole and m.grantor = 'boundary17_fixture_grantor'::regrole
    and m.admin_option and not m.inherit_option and not m.set_option
), 'scoped assertion rejects a distinct grantor recorded for the creator pair');
rollback to savepoint scoped_bootstrap_grantor;

-- Removing ADMIN before the migration's REVOKE could fail at authorization
-- rather than the final tuple assertion. Change the option after the temporary
-- grant is gone and verify rejection with exactly one membership row.
savepoint scoped_bootstrap_admin;
grant attendance_boundary_owner to postgres with admin false, inherit false, set false;
select pg_temp.assert_ownership(not pg_temp.expected_bootstrap_membership() and (
  select count(*) = 1 and bool_and(m.grantor = 10 and not m.admin_option)
  from pg_auth_members m where m.roleid = 'attendance_boundary_owner'::regrole
), 'scoped assertion rejects the bootstrap row with ADMIN false');
rollback to savepoint scoped_bootstrap_admin;
select pg_temp.assert_ownership(pg_temp.expected_bootstrap_membership(), 'scoped drift leaves no residual membership changes');

-- Both definer trigger bodies must work after the temporary membership ends.
set session authorization postgres;
do $legitimate$
declare
  v_worker uuid := gen_random_uuid();
  v_admin_id uuid := gen_random_uuid();
  v_branch_id uuid := gen_random_uuid();
  v_shift_id uuid := gen_random_uuid();
  v_schedule_id uuid;
  v_branch_version_before bigint;
  v_branch_version_after bigint;
  v_schedule_version_before bigint;
  v_schedule_version_after bigint;
  v_schedule_state public.work_schedule_status;
  v_work_day date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date + 1;
begin
  insert into auth.users(id, email) values (v_worker, v_worker || '@example.invalid'),
    (v_admin_id, v_admin_id || '@example.invalid');
  update public.profiles as p set role = 'ADMIN' where p.id = v_admin_id;
  insert into public.branches(id, branch_code, name, latitude, longitude)
    values (v_branch_id, 'BOUNDARY17', 'Boundary fixture', 10, 106);
  perform public.admin_create_employee_record(v_admin_id, v_worker, 'Boundary Worker',
    'EMPLOYEE', 'BOUNDARY17-W', null, 'FULL_TIME', v_work_day - 1, v_branch_id);
  insert into public.shifts(id, branch_id, code, name, start_time, end_time)
    values (v_shift_id, v_branch_id, 'FI', 'Fixture shift', '09:00', '17:00');
  perform set_config('request.jwt.claim.sub', v_admin_id::text, true);
  set local role authenticated;
  select b.attendance_context_version into strict v_branch_version_before
    from public.branches as b where b.id = v_branch_id;
  update public.branches as b set attendance_radius_m = b.attendance_radius_m + 1 where b.id = v_branch_id
    returning b.attendance_context_version into strict v_branch_version_after;
  if v_branch_version_after <= v_branch_version_before then
    raise exception 'Phase 2 branch update did not advance its context version';
  end if;
  v_schedule_id := public.phase3_work_schedule_create(v_worker, v_branch_id, v_shift_id, v_work_day, null);
  select s.attendance_context_version into strict v_schedule_version_before
    from public.work_schedules as s where s.id = v_schedule_id;
  perform public.phase3_work_schedule_cancel(v_schedule_id, 'Fixture cancellation');
  select s.attendance_context_version, s.status into strict v_schedule_version_after, v_schedule_state
    from public.work_schedules as s where s.id = v_schedule_id;
  if v_schedule_version_after <= v_schedule_version_before or v_schedule_state is distinct from 'CANCELLED' then
    raise exception 'Phase 3 cancellation did not advance the exact schedule context and status';
  end if;
  reset role;
end;
$legitimate$;
reset session authorization;

-- Read the control row as the existing bootstrap observer. The publishing
-- postgres session has no new control-table privileges or owner membership.
select c.context_epoch as before_publish from private.attendance_security_control as c where c.singleton
\gset
set session authorization postgres;
insert into private.attendance_policy_versions (
  version, effective_at, business_timezone, early_in_minutes, late_in_minutes, last_in_minutes,
  checkout_minutes, challenge_seconds, gps_seconds, gps_accuracy_m, provider_seconds, idempotency_days
)
  select 2, p.effective_at + interval '1 day', p.business_timezone, p.early_in_minutes, p.late_in_minutes,
    p.last_in_minutes, p.checkout_minutes, p.challenge_seconds, p.gps_seconds, p.gps_accuracy_m,
    p.provider_seconds, p.idempotency_days
  from private.attendance_policy_versions as p where p.version = 1;
reset session authorization;
select pg_temp.assert_ownership(
  (select c.context_epoch from private.attendance_security_control as c where c.singleton) > :'before_publish'::bigint
  and exists (select 1 from private.attendance_policy_versions v2
    join private.attendance_policy_versions v1 on v1.version = 1
    where v2.version = 2 and v2.effective_at = v1.effective_at + interval '1 day'),
  'the intended policy version exists and publication advanced the epoch'
);
select c.context_epoch as after_publish from private.attendance_security_control as c where c.singleton
\gset
set session authorization postgres;
do $failed_policy$
declare
  v_violated_constraint text;
  v_error_message text;
begin
  insert into private.attendance_policy_versions (
    version, effective_at, business_timezone, early_in_minutes, late_in_minutes, last_in_minutes,
    checkout_minutes, challenge_seconds, gps_seconds, gps_accuracy_m, provider_seconds, idempotency_days
  )
    select 2, p.effective_at + interval '1 day', p.business_timezone, p.early_in_minutes, p.late_in_minutes,
      p.last_in_minutes, p.checkout_minutes, p.challenge_seconds, p.gps_seconds, p.gps_accuracy_m,
      p.provider_seconds, p.idempotency_days
    from private.attendance_policy_versions as p where p.version = 2;
  raise exception 'Duplicate policy version was accepted';
exception when unique_violation then
  get stacked diagnostics v_violated_constraint = constraint_name, v_error_message = message_text;
  if v_violated_constraint is distinct from 'attendance_policy_versions_pkey'
    or v_error_message is distinct from 'duplicate key value violates unique constraint "attendance_policy_versions_pkey"' then
    raise;
  end if;
end;
$failed_policy$;
reset session authorization;
select pg_temp.assert_ownership(
  (select c.context_epoch from private.attendance_security_control as c where c.singleton) = :'after_publish'::bigint,
  'failed duplicate policy publication did not persist an epoch change'
);
rollback to savepoint positive_cli_postgres;
select pg_temp.assert_ownership(pg_temp.original_boundary(), 'CLI role-switch fixture rollback');

rollback;
