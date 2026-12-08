-- 4B.4B disposable native PostgreSQL only. Apply the original nine migrations
-- first using the Phase 4A native bootstrap; do not apply 4B.4B separately.
\ir phase4a.target.sql
begin;
\ir phase4a.fresh.sql
set local statement_timeout = '30s';
set local lc_messages = 'C';

create function pg_temp.assert_boundary(ok boolean, detail text)
returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception '%', detail; end if;
end;
$$;

-- Snapshot ownership and definitions before the cutover.
create temp table boundary_functions as
select oid, proowner, pg_get_functiondef(oid) as definition from pg_proc
where oid in ('public.attendance_close_overdue(uuid)'::regprocedure,
  'public.attendance_read_requests(timestamptz,integer)'::regprocedure,
  'public.attendance_read_session_audit(uuid)'::regprocedure);
create temp table boundary_tables as
select oid, relowner from pg_class where oid in (
  'public.profiles'::regclass, 'public.employees'::regclass, 'public.branches'::regclass,
  'public.branch_assignments'::regclass, 'public.work_schedules'::regclass,
  'private.attendance_challenges'::regclass, 'private.attendance_trusted_verifiers'::regclass
);

savepoint boundary_dependency_case;
create view private.boundary_fixture_dependency as
select public.attendance_submit(null::uuid, null::uuid, null::uuid, null::text, null::bytea, null::bytea);
\set ON_ERROR_STOP off
\ir ../../docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql
\set boundary_failure :SQLSTATE
\set boundary_message :LAST_ERROR_MESSAGE
\set ON_ERROR_STOP on
rollback to savepoint boundary_dependency_case;
select pg_temp.assert_boundary(:'boundary_failure' = '2BP01'
  and :'boundary_message' ~ '^cannot drop function (public[.])?attendance_submit[(].*[)] because other objects depend on it$'
  and has_function_privilege('service_role', 'public.attendance_submit(uuid,uuid,uuid,text,bytea,bytea)', 'EXECUTE'),
  'RESTRICT dependency failure must leave the original path intact');

savepoint boundary_assertion_case;
-- The signature allowlist must also see attendance-prefixed routines outside public/private.
create schema boundary_fixture_other;
create function boundary_fixture_other.attendance_fixture_unexpected() returns integer language sql as 'select 1';
\set ON_ERROR_STOP off
\ir ../../docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql
\set boundary_failure :SQLSTATE
\set boundary_message :LAST_ERROR_MESSAGE
\set ON_ERROR_STOP on
rollback to savepoint boundary_assertion_case;
select pg_temp.assert_boundary(:'boundary_failure' = 'P0001'
  and :'boundary_message' = 'Unexpected attendance function or overload'
  and to_regclass('private.attendance_security_control') is null
  and not exists (select 1 from pg_roles where rolname = 'attendance_boundary_owner')
  and has_function_privilege('service_role', 'public.attendance_submit(uuid,uuid,uuid,text,bytea,bytea)', 'EXECUTE'),
  'catalog assertion failure must roll back the role, schema and legacy ACL');

savepoint boundary_acl_case;
-- Column-only effective access on a previously unchecked private table.
grant select (transaction_ref) on private.attendance_provider_transactions to service_role;
\set ON_ERROR_STOP off
\ir ../../docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql
\set boundary_failure :SQLSTATE
\set boundary_message :LAST_ERROR_MESSAGE
\set ON_ERROR_STOP on
rollback to savepoint boundary_acl_case;
select pg_temp.assert_boundary(:'boundary_failure' = 'P0001'
  and :'boundary_message' = 'Unexpected effective attendance table privilege for service_role on private.attendance_provider_transactions'
  and not has_any_column_privilege('service_role', 'private.attendance_provider_transactions', 'SELECT')
  and to_regclass('private.attendance_security_control') is null
  and to_regprocedure('public.attendance_submit(uuid,uuid,uuid,text,bytea,bytea)') is not null,
  'column-level ACL drift aborts the migration atomically');

create temp table boundary_fixture (
  admin_id uuid not null, worker uuid not null, second_worker uuid not null,
  branch_id uuid not null, shift_id uuid not null, schedule_id uuid not null,
  request_id uuid not null, challenge_id uuid not null, day date not null,
  issued_at timestamptz not null, digest bytea not null
);

do $seed$
declare
  f boundary_fixture%rowtype;
begin
  insert into boundary_fixture values (
    gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(),
    gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(),
    (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date + 1, clock_timestamp(),
    sha256(convert_to(gen_random_uuid()::text, 'UTF8'))
  ) returning * into f;
  insert into auth.users(id, email) values (f.admin_id, f.admin_id || '@example.invalid'),
    (f.worker, f.worker || '@example.invalid'), (f.second_worker, f.second_worker || '@example.invalid');
  update public.profiles set role = 'ADMIN' where id = f.admin_id;
  insert into public.employees(user_id, employee_code, employment_type, start_date)
    values (f.worker, left(f.worker::text, 24), 'FULL_TIME', f.day - 1);
  insert into public.branches(id, branch_code, name, latitude, longitude)
    values (f.branch_id, 'BOUNDARY-A', 'Synthetic branch', 10, 106);
  insert into public.branch_assignments(user_id, branch_id, assigned_at)
    values (f.worker, f.branch_id, f.day - 1);
  insert into public.shifts(id, branch_id, code, name, start_time, end_time)
    values (f.shift_id, f.branch_id, 'FI', 'Fixture shift', '09:00', '17:00');
  insert into public.work_schedules(id, employee_id, branch_id, shift_id, work_date,
    scheduled_start_at, scheduled_end_at, shift_code_snapshot, shift_name_snapshot, break_minutes_snapshot)
    values (f.schedule_id, f.worker, f.branch_id, f.shift_id, f.day,
      (f.day + time '09:00') at time zone 'Asia/Ho_Chi_Minh',
      (f.day + time '17:00') at time zone 'Asia/Ho_Chi_Minh', 'FI', 'Fixture shift', 0);
  insert into private.attendance_requests(id, actor_uid, idempotency_key, intent_digest, action,
    schedule_id, branch_id, received_at, issuance_policy_version)
    values (f.request_id, f.worker, gen_random_uuid(), f.digest, 'CHECK_IN',
      f.schedule_id, f.branch_id, f.issued_at, 1);
  insert into private.attendance_challenges(id, request_id, nonce_digest, policy_version,
    context_digest, issued_at, expires_at)
    values (f.challenge_id, f.request_id, f.digest, 1, f.digest, f.issued_at, f.issued_at + interval '180 seconds');
  insert into private.attendance_trusted_verifiers(verifier_id, factor) values ('synthetic-history', 'GPS');
  insert into private.attendance_policy_versions
    select 2, f.issued_at + interval '1 day', business_timezone, early_in_minutes, late_in_minutes,
      last_in_minutes, checkout_minutes, challenge_seconds, gps_seconds, gps_accuracy_m, provider_seconds, idempotency_days
    from private.attendance_policy_versions where version = 1;
end;
$seed$;

create temp table boundary_schedule_stamp as select id, updated_at from public.work_schedules;
\ir ../../docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql

select pg_temp.assert_boundary(to_regprocedure('public.attendance_submit(uuid,uuid,uuid,text,bytea,bytea)') is null
  and not has_function_privilege('service_role', 'public.attendance_close_overdue(uuid)', 'EXECUTE'),
  'legacy RPC removed and maintenance isolated');
select pg_temp.assert_boundary(not exists (
  select 1 from pg_auth_members where roleid = 'attendance_boundary_owner'::regrole
    or member = 'attendance_boundary_owner'::regrole
) and not has_schema_privilege('attendance_boundary_owner', 'private', 'CREATE')
  and has_schema_privilege('attendance_boundary_owner', 'private', 'USAGE'),
  'PG15 retains no memberships and only private schema usage');

with targets(relation) as (
  values ('public.attendance_sessions'::regclass), ('private.attendance_policy_versions'::regclass),
    ('private.attendance_requests'::regclass), ('private.attendance_challenges'::regclass),
    ('private.attendance_trusted_verifiers'::regclass), ('private.attendance_provider_transactions'::regclass),
    ('private.attendance_verification_results'::regclass), ('private.attendance_session_audit'::regclass),
    ('private.attendance_security_control'::regclass)
), app_roles(role_name) as (values ('anon'), ('authenticated'), ('service_role'))
select pg_temp.assert_boundary(
  c.relrowsecurity and not c.relforcerowsecurity
  and not has_schema_privilege(role_name, 'private', 'USAGE,CREATE')
  and not has_table_privilege(role_name, relation, 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
  and not has_any_column_privilege(role_name, relation, 'INSERT,UPDATE,REFERENCES')
  and has_any_column_privilege(role_name, relation, 'SELECT') =
    (role_name = 'authenticated' and relation = 'public.attendance_sessions'::regclass),
  format('RLS or effective ACL drift for %s on %s', role_name, relation)
)
from targets cross join app_roles join pg_class c on c.oid = relation;

select pg_temp.assert_boundary(
  has_function_privilege(role_name, 'public.attendance_read_requests(timestamptz,integer)', 'EXECUTE') =
    (role_name = 'authenticated')
  and has_function_privilege(role_name, 'public.attendance_read_session_audit(uuid)', 'EXECUTE') =
    (role_name = 'authenticated'),
  format('Read RPC grant drift for %s', role_name)
)
from (values ('anon'), ('authenticated'), ('service_role')) roles(role_name);

-- Temporarily let the disposable test roles resolve private object names so
-- the following checks prove table ACL denial independently of schema denial.
savepoint boundary_table_denials;
grant usage on schema private to authenticated, service_role;
do $table_denials$
declare
  f boundary_fixture%rowtype;
  error_message text;
begin
  select * into strict f from boundary_fixture;
  set local role authenticated;
  begin
    insert into private.attendance_policy_versions values (
      99, f.issued_at + interval '2 days', 'Asia/Ho_Chi_Minh', 15, 5, 60, 120, 180, 30, 30, 60, 7
    );
    raise exception 'Unauthorized policy insert succeeded';
  exception when insufficient_privilege then
    get stacked diagnostics error_message = message_text;
    perform pg_temp.assert_boundary(error_message = 'permission denied for table attendance_policy_versions', error_message);
  end;
  reset role;
  set local role service_role;
  begin
    insert into private.attendance_verification_results(
      challenge_id, factor, verifier_id, verdict, verified_at, valid_until
    ) values (f.challenge_id, 'GPS', 'synthetic-history', 'FAIL', f.issued_at, f.issued_at + interval '1 second');
    raise exception 'Unauthorized evidence insert succeeded';
  exception when insufficient_privilege then
    get stacked diagnostics error_message = message_text;
    perform pg_temp.assert_boundary(error_message = 'permission denied for table attendance_verification_results', error_message);
  end;
  begin
    insert into private.attendance_provider_transactions(challenge_id, provider, transaction_ref)
      values (f.challenge_id, 'synthetic-provider', 'synthetic-transaction');
    raise exception 'Unauthorized provider transaction insert succeeded';
  exception when insufficient_privilege then
    get stacked diagnostics error_message = message_text;
    perform pg_temp.assert_boundary(error_message = 'permission denied for table attendance_provider_transactions', error_message);
  end;
  reset role;
end;
$table_denials$;
rollback to savepoint boundary_table_denials;
select pg_temp.assert_boundary(not exists (
  select 1 from boundary_functions b left join pg_proc p on p.oid = b.oid
  where p.proowner is distinct from b.proowner or pg_get_functiondef(p.oid) is distinct from b.definition
) and not exists (
  select 1 from boundary_tables b left join pg_class c on c.oid = b.oid
  where c.relowner is distinct from b.relowner
), 'existing read/maintenance definitions and existing owners preserved');
select pg_temp.assert_boundary(not exists (
  select 1 from boundary_schedule_stamp b join public.work_schedules s using (id)
  where b.updated_at is distinct from s.updated_at
), 'backfill leaves existing audit timestamps intact');
select pg_temp.assert_boundary(count(*) = 7 and count(distinct v) = 7 and min(v) > 0,
  'all seeded context rows received distinct positive versions')
from (
  select attendance_context_version v from public.profiles
  union all select attendance_context_version from public.employees
  union all select attendance_context_version from public.branches
  union all select attendance_context_version from public.branch_assignments
  union all select attendance_context_version from public.work_schedules
) versions;

do $checks$
declare
  f boundary_fixture%rowtype;
  first_version bigint;
  changed_version bigint;
  next_version bigint;
  new_request uuid := gen_random_uuid();
  new_challenge uuid;
  new_schedule uuid;
  destination_request uuid := gen_random_uuid();
  denied_role name;
  failure_detail text;
begin
  select * into strict f from boundary_fixture;
  perform pg_temp.assert_boundary(exists (
    select 1 from private.attendance_challenges where id = f.challenge_id
      and protocol_version = 1 and nonce_digest = f.digest and consumed_at is null
  ) and exists (
    select 1 from private.attendance_requests where id = f.request_id and outcome = 'PENDING'
  ), 'V1 challenge remains inert and unchanged');

  perform set_config('request.jwt.claim.sub', f.worker::text, true);
  set local role authenticated;
  perform pg_temp.assert_boundary((select count(*) from public.attendance_read_requests()) = 0,
    'authenticated request read runs and excludes pending rows');
  perform pg_temp.assert_boundary((select count(*) from public.attendance_read_session_audit(f.schedule_id)) = 0,
    'authenticated audit read runs without an attendance session');
  reset role;
  for denied_role in select unnest(array['anon', 'service_role']::name[]) loop
    execute format('set local role %I', denied_role);
    begin
      perform public.attendance_read_requests();
      raise exception 'Forbidden request read succeeded';
    exception when insufficient_privilege then
      get stacked diagnostics failure_detail = message_text;
      perform pg_temp.assert_boundary(failure_detail = 'permission denied for function attendance_read_requests', failure_detail);
    end;
    begin
      perform public.attendance_read_session_audit(f.schedule_id);
      raise exception 'Forbidden audit read succeeded';
    exception when insufficient_privilege then
      get stacked diagnostics failure_detail = message_text;
      perform pg_temp.assert_boundary(failure_detail = 'permission denied for function attendance_read_session_audit', failure_detail);
    end;
    reset role;
  end loop;

  set local role service_role;
  begin
    perform public.attendance_close_overdue(f.worker);
    raise exception 'Service role could execute overdue maintenance';
  exception when insufficient_privilege then
    get stacked diagnostics failure_detail = message_text;
    perform pg_temp.assert_boundary(failure_detail = 'permission denied for function attendance_close_overdue', failure_detail);
  end;
  begin
    perform nextval('private.attendance_context_version_seq'::regclass);
    raise exception 'Service role could advance the context sequence';
  exception when insufficient_privilege then
    get stacked diagnostics failure_detail = message_text;
    perform pg_temp.assert_boundary(failure_detail = 'permission denied for schema private', failure_detail);
  end;
  reset role;

  set local role authenticated;
  begin
    update private.attendance_requests set reason_code = 'UNAUTHORIZED' where id = f.request_id;
    raise exception 'Authenticated role could mutate private requests';
  exception when insufficient_privilege then
    get stacked diagnostics failure_detail = message_text;
    perform pg_temp.assert_boundary(failure_detail = 'permission denied for schema private', failure_detail);
  end;
  begin
    delete from public.attendance_sessions where schedule_id = f.schedule_id;
    raise exception 'Authenticated role could delete attendance sessions';
  exception when insufficient_privilege then
    get stacked diagnostics failure_detail = message_text;
    perform pg_temp.assert_boundary(failure_detail = 'permission denied for table attendance_sessions', failure_detail);
  end;
  reset role;

  insert into private.attendance_requests(id, actor_uid, idempotency_key, intent_digest, action,
    schedule_id, branch_id, received_at, issuance_policy_version)
    values (new_request, f.worker, gen_random_uuid(), f.digest, 'CHECK_IN',
      f.schedule_id, f.branch_id, f.issued_at, 1),
      (destination_request, f.worker, gen_random_uuid(), f.digest, 'CHECK_IN',
      f.schedule_id, f.branch_id, f.issued_at, 1);
  begin
    insert into private.attendance_challenges(request_id, protocol_version, nonce_digest, policy_version,
      context_digest, issued_at, expires_at)
      values (new_request, 2, f.digest, 1, f.digest, f.issued_at, f.issued_at + interval '180 seconds');
    raise exception 'V2 nonce digest was accepted';
  exception when check_violation then
    get stacked diagnostics failure_detail = constraint_name;
    perform pg_temp.assert_boundary(failure_detail = 'attendance_challenge_protocol_nonce', failure_detail);
  end;
  begin
    insert into private.attendance_challenges(request_id, protocol_version, policy_version,
      context_digest, issued_at, expires_at)
      values (new_request, 1, 1, f.digest, f.issued_at, f.issued_at + interval '180 seconds');
    raise exception 'V1 null nonce digest was accepted';
  exception when check_violation then
    get stacked diagnostics failure_detail = constraint_name;
    perform pg_temp.assert_boundary(failure_detail = 'attendance_challenge_protocol_nonce', failure_detail);
  end;
  begin
    insert into private.attendance_challenges(request_id, protocol_version, nonce_digest, policy_version,
      context_digest, issued_at, expires_at)
      values (new_request, 1, f.digest, 1, f.digest, f.issued_at, f.issued_at + interval '180 seconds');
    raise exception 'Historical V1 nonce digest uniqueness was lost';
  exception when unique_violation then
    get stacked diagnostics failure_detail = constraint_name;
    perform pg_temp.assert_boundary(failure_detail = 'attendance_challenges_nonce_digest_key', failure_detail);
  end;
  begin
    insert into private.attendance_challenges(request_id, protocol_version, policy_version,
      context_digest, issued_at, expires_at)
      values (new_request, 3, 1, f.digest, f.issued_at, f.issued_at + interval '180 seconds');
    raise exception 'Unknown protocol was allowed';
  exception when check_violation then
    get stacked diagnostics failure_detail = constraint_name;
    perform pg_temp.assert_boundary(failure_detail = 'attendance_challenge_protocol_nonce', failure_detail);
  end;
  insert into private.attendance_challenges(request_id, protocol_version, policy_version,
    context_digest, issued_at, expires_at)
    values (new_request, 2, 1, f.digest, f.issued_at, f.issued_at + interval '180 seconds')
    returning id into new_challenge;
  begin
    update private.attendance_challenges set expires_at = expires_at - interval '1 second'
      where id = new_challenge;
    raise exception 'Challenge expiry was mutable';
  exception when check_violation then
    get stacked diagnostics failure_detail = message_text;
    perform pg_temp.assert_boundary(failure_detail = 'Attendance challenge history is immutable', failure_detail);
  end;
  -- Test each initial consumption separately against the same unconsumed row.
  -- Policy 2 exists, but changing it alone would also break the composite
  -- request/policy FK. Every case must report the BEFORE trigger's own message.
  -- The protocol case supplies the matching V1 digest shape.
  begin
    update private.attendance_challenges set consumed_at = f.issued_at, id = gen_random_uuid()
      where id = new_challenge;
    raise exception 'Initial consumption allowed a change to ID';
  exception when check_violation then
    get stacked diagnostics failure_detail = message_text;
    perform pg_temp.assert_boundary(failure_detail = 'Attendance challenge history is immutable', failure_detail);
  end;
  begin
    update private.attendance_challenges set consumed_at = f.issued_at, request_id = destination_request
      where id = new_challenge;
    raise exception 'Initial consumption allowed a change to request binding';
  exception when check_violation then
    get stacked diagnostics failure_detail = message_text;
    perform pg_temp.assert_boundary(failure_detail = 'Attendance challenge history is immutable', failure_detail);
  end;
  begin
    update private.attendance_challenges set consumed_at = f.issued_at, policy_version = 2
      where id = new_challenge;
    raise exception 'Initial consumption allowed a change to policy binding';
  exception when check_violation then
    get stacked diagnostics failure_detail = message_text;
    perform pg_temp.assert_boundary(failure_detail = 'Attendance challenge history is immutable', failure_detail);
  end;
  begin
    update private.attendance_challenges set consumed_at = f.issued_at, context_digest = sha256(convert_to('different context', 'UTF8'))
      where id = new_challenge;
    raise exception 'Initial consumption allowed a change to context digest';
  exception when check_violation then
    get stacked diagnostics failure_detail = message_text;
    perform pg_temp.assert_boundary(failure_detail = 'Attendance challenge history is immutable', failure_detail);
  end;
  begin
    update private.attendance_challenges set consumed_at = f.issued_at, protocol_version = 1,
      nonce_digest = sha256(convert_to('unused V1 digest', 'UTF8'))
      where id = new_challenge;
    raise exception 'Initial consumption allowed a change to protocol version';
  exception when check_violation then
    get stacked diagnostics failure_detail = message_text;
    perform pg_temp.assert_boundary(failure_detail = 'Attendance challenge history is immutable', failure_detail);
  end;
  update private.attendance_challenges set consumed_at = f.issued_at where id = new_challenge;
  begin
    update private.attendance_challenges set consumed_at = null where id = new_challenge;
    raise exception 'Challenge consumption was reversible';
  exception when check_violation then
    get stacked diagnostics failure_detail = message_text;
    perform pg_temp.assert_boundary(failure_detail = 'Attendance challenge history is immutable', failure_detail);
  end;
  begin
    update private.attendance_challenges set consumed_at = f.issued_at + interval '1 second'
      where id = new_challenge;
    raise exception 'Challenge consumption timestamp could be replaced';
  exception when check_violation then
    get stacked diagnostics failure_detail = message_text;
    perform pg_temp.assert_boundary(failure_detail = 'Attendance challenge history is immutable', failure_detail);
  end;
  begin
    delete from private.attendance_challenges where id = new_challenge;
    raise exception 'Challenge deletion was allowed';
  exception when check_violation then
    get stacked diagnostics failure_detail = message_text;
    perform pg_temp.assert_boundary(failure_detail = 'Attendance challenge history is immutable', failure_detail);
  end;

  begin
    update private.attendance_security_control set activation_enabled = true;
    raise exception 'Activation was allowed';
  exception when check_violation then
    get stacked diagnostics failure_detail = constraint_name;
    perform pg_temp.assert_boundary(failure_detail = 'attendance_activation_hard_disabled', failure_detail);
  end;
  perform pg_temp.assert_boundary(exists (
    select 1 from private.attendance_trusted_verifiers where verifier_id = 'synthetic-history'
      and not enabled and status_version > 0
  ), 'existing verifier disabled and backfilled');
  begin
    update private.attendance_trusted_verifiers set enabled = true where verifier_id = 'synthetic-history';
    raise exception 'Verifier enablement was allowed';
  exception when check_violation then
    get stacked diagnostics failure_detail = constraint_name;
    perform pg_temp.assert_boundary(failure_detail = 'attendance_verifier_hard_disabled', failure_detail);
  end;
  begin
    insert into private.attendance_trusted_verifiers(verifier_id, factor, enabled, status_version)
      values ('synthetic-disabled-check', 'PUBLIC_IPV4', true, 1);
    raise exception 'An enabled IPv4 verifier could be inserted';
  exception when check_violation then
    get stacked diagnostics failure_detail = constraint_name;
    perform pg_temp.assert_boundary(failure_detail = 'attendance_verifier_hard_disabled', failure_detail);
  end;
  select context_epoch into strict first_version from private.attendance_security_control;
  insert into private.attendance_policy_versions
    select 3, f.issued_at + interval '2 days', business_timezone, early_in_minutes, late_in_minutes,
      last_in_minutes, checkout_minutes, challenge_seconds, gps_seconds, gps_accuracy_m, provider_seconds, idempotency_days
    from private.attendance_policy_versions where version = 1;
  select context_epoch into strict changed_version from private.attendance_security_control;
  perform pg_temp.assert_boundary(changed_version > first_version, 'policy publication advances the epoch');
  begin
    insert into private.attendance_policy_versions
      select version, effective_at + interval '1 day', business_timezone, early_in_minutes, late_in_minutes,
        last_in_minutes, checkout_minutes, challenge_seconds, gps_seconds, gps_accuracy_m, provider_seconds, idempotency_days
      from private.attendance_policy_versions where version = 3;
    raise exception 'Duplicate policy version was allowed';
  exception when unique_violation then
    get stacked diagnostics failure_detail = constraint_name;
    perform pg_temp.assert_boundary(failure_detail = 'attendance_policy_versions_pkey', failure_detail);
  end;
  perform pg_temp.assert_boundary((select context_epoch from private.attendance_security_control) = changed_version,
    'failed policy publication rolls back the epoch update');

  insert into public.branches(branch_code, name, latitude, longitude, attendance_context_version)
    values ('BOUNDARY-B', 'Synthetic branch B', 10, 106, -1) returning attendance_context_version into next_version;
  perform pg_temp.assert_boundary(next_version > 0, 'insert ignores the supplied version');

  select attendance_context_version into strict first_version from public.profiles where id = f.worker;
  update public.profiles set role = 'MANAGER' where id = f.worker returning attendance_context_version into changed_version;
  update public.profiles set role = 'EMPLOYEE' where id = f.worker returning attendance_context_version into next_version;
  perform pg_temp.assert_boundary(first_version < changed_version and changed_version < next_version,
    'role change and restoration receive fresh versions');
  select attendance_context_version into strict first_version from public.employees where user_id = f.worker;
  update public.employees set is_active = false where user_id = f.worker returning attendance_context_version into changed_version;
  update public.employees set is_active = true where user_id = f.worker returning attendance_context_version into next_version;
  perform pg_temp.assert_boundary(first_version < changed_version and changed_version < next_version,
    'employee eligibility restoration receives a fresh version');
  select attendance_context_version into strict first_version from public.branch_assignments where user_id = f.worker;
  update public.branch_assignments set ended_at = f.day where user_id = f.worker
    returning attendance_context_version into changed_version;
  update public.branch_assignments set ended_at = null where user_id = f.worker
    returning attendance_context_version into next_version;
  perform pg_temp.assert_boundary(first_version < changed_version and changed_version < next_version,
    'assignment restoration receives a fresh version');

  perform set_config('request.jwt.claim.sub', f.admin_id::text, true);
  set local role service_role;
  perform public.admin_create_employee_record(f.admin_id, f.second_worker, 'Second Worker',
    'EMPLOYEE', 'BOUNDARY-W2', null, 'FULL_TIME', f.day - 1, f.branch_id);
  reset role;

  set local role authenticated;
  select attendance_context_version into strict first_version from public.branches where id = f.branch_id;
  update public.branches set name = 'Display rename', attendance_context_version = -1 where id = f.branch_id
    returning attendance_context_version into changed_version;
  perform pg_temp.assert_boundary(changed_version = first_version, 'display edit ignores a supplied version');
  update public.branches set attendance_radius_m = 101 where id = f.branch_id
    returning attendance_context_version into changed_version;
  update public.branches set attendance_radius_m = 100 where id = f.branch_id
    returning attendance_context_version into next_version;
  perform pg_temp.assert_boundary(first_version < changed_version and changed_version < next_version,
    'security update and restoration receive fresh versions');
  perform public.admin_update_employee_record(f.second_worker, 'Second Worker RENAMED', null,
    'FULL_TIME', f.day - 1, true);
  perform public.admin_assign_user_to_branch(f.second_worker, f.branch_id);

  select attendance_context_version into strict first_version from public.work_schedules where id = f.schedule_id;
  perform public.phase3_work_schedule_update(f.schedule_id, f.worker, f.branch_id, f.shift_id, f.day, 'Display note');
  select attendance_context_version into strict changed_version from public.work_schedules where id = f.schedule_id;
  perform pg_temp.assert_boundary(changed_version = first_version, 'schedule note preserves context');
  perform public.phase3_work_schedule_update(f.schedule_id, f.worker, f.branch_id, f.shift_id, f.day + 1, null);
  select attendance_context_version into strict changed_version from public.work_schedules where id = f.schedule_id;
  perform pg_temp.assert_boundary(changed_version > first_version, 'schedule reschedule advances context');
  perform public.phase3_work_schedule_cancel(f.schedule_id, 'Fixture cancellation');
  select attendance_context_version into strict next_version from public.work_schedules where id = f.schedule_id;
  perform pg_temp.assert_boundary(next_version > changed_version, 'schedule cancellation advances context');
  new_schedule := public.phase3_work_schedule_create(f.worker, f.branch_id, f.shift_id, f.day + 2, null);
  perform pg_temp.assert_boundary((select attendance_context_version from public.work_schedules
    where id = new_schedule) > 0, 'ordinary schedule create stamps context');
  perform pg_temp.assert_boundary(public.phase3_work_schedule_bulk_create(f.branch_id, f.shift_id,
    jsonb_build_array(jsonb_build_object('employee_id', f.second_worker, 'work_date', f.day + 2))) = 1,
    'bulk schedule create remains compatible');
  reset role;
end;
$checks$;

rollback;
