-- Run with the native disposable database procedure in PHASE4_ACCEPTANCE.md.
\ir phase4a.target.sql
begin;
\ir phase4a.fresh.sql
set local timezone = 'Asia/Ho_Chi_Minh';

create function pg_temp.assert(p_check boolean, p_message text)
returns void language plpgsql as $$
begin
  if p_check is distinct from true then raise exception '%', p_message; end if;
end;
$$;

create function pg_temp.evidence(p_challenge uuid, p_mode text default 'PASS', p_ref text default null)
returns void language plpgsql as $$
begin
  insert into private.attendance_provider_transactions(challenge_id, provider, transaction_ref)
    values (p_challenge, 'local-only', coalesce(p_ref, p_challenge::text));
  insert into private.attendance_verification_results(challenge_id, factor, verifier_id,
    verdict, verified_at, valid_until, gps_sample_at, gps_distance_m, gps_accuracy_m, provider_challenge_id)
  select c.id, v.factor, v.verifier_id,
    case when p_mode = v.factor then 'FAIL' else 'PASS' end,
    c.issued_at, case when p_mode = 'EXPIRED' then c.issued_at + interval '1 microsecond'
      else least(c.expires_at, c.issued_at + interval '60 seconds') end,
    case when v.factor = 'GPS' and p_mode <> 'GPS' then c.issued_at end,
    case when v.factor = 'GPS' and p_mode <> 'GPS' then 70 end,
    case when v.factor = 'GPS' and p_mode <> 'GPS' then 30 end,
    case when v.factor in ('FACE_1_TO_1', 'LIVENESS') then c.id end
  from private.attendance_challenges c
  cross join private.attendance_trusted_verifiers v
  where c.id = p_challenge and v.verifier_id = 'local-only';
end;
$$;

create function pg_temp.force_audit_failure()
returns trigger language plpgsql as $$
begin
  if new.event_type = 'CHECKED_IN' then raise exception 'forced audit failure'; end if;
  return new;
end;
$$;

do $$
declare
  worker uuid := gen_random_uuid();
  manager uuid := gen_random_uuid();
  branch_a uuid := gen_random_uuid();
  branch_b uuid := gen_random_uuid();
  assignment uuid;
  shift uuid := gen_random_uuid();
  current_ca uuid := gen_random_uuid();
  next_ca uuid := gen_random_uuid();
  overdue_ca uuid := gen_random_uuid();
  checkout_key uuid := gen_random_uuid();
  checkin_key uuid := gen_random_uuid();
  attempt uuid;
  challenge uuid;
  checkout_challenge uuid;
  nonce bytea := sha256(convert_to(gen_random_uuid()::text, 'UTF8'));
  digest bytea;
  response jsonb;
  business_day date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
  started timestamptz := clock_timestamp() + interval '10 minutes';
  mode text;
  overnight record;
  overdue_deadline timestamptz := started - interval '12 hours';
  boundary_start timestamptz;
  test_offset integer;
  expected_timing text;
  original_schedule public.work_schedules%rowtype;
  modified_schedule public.work_schedules%rowtype;
  branch_snapshot public.branches%rowtype;
begin
  digest := sha256(nonce);
  insert into auth.users(id, email) values (worker, worker::text || '@example.com'),
    (manager, manager::text || '@example.com');
  update public.profiles set role = 'MANAGER' where id = manager;
  insert into public.employees(user_id, employee_code, employment_type, start_date)
    values (worker, left(worker::text, 24), 'FULL_TIME', business_day),
      (manager, left(manager::text, 24), 'FULL_TIME', business_day);
  insert into public.branches(id, branch_code, name, latitude, longitude, wifi_public_ipv4,
    wifi_verification_enabled)
    values (branch_a, 'P4-A-' || left(branch_a::text, 8), 'Fixture A', 10, 106, '8.8.8.8', true),
      (branch_b, 'P4-B-' || left(branch_b::text, 8), 'Fixture B', 10, 106, '8.8.4.4', true);
  insert into public.branch_assignments(user_id, branch_id, assigned_at)
    values (worker, branch_a, business_day) returning id into assignment;
  insert into public.branch_assignments(user_id, branch_id, assigned_at)
    values (manager, branch_a, business_day);
  insert into public.shifts(id, branch_id, code, name, start_time, end_time, is_active)
    values (shift, branch_a, 'P4', 'Fixture template', '23:30', '05:30', false);
  insert into public.work_schedules(id, employee_id, branch_id, shift_id, work_date,
    scheduled_start_at, scheduled_end_at, shift_code_snapshot, shift_name_snapshot, break_minutes_snapshot)
    values (current_ca, worker, branch_a, shift, business_day, started,
       started + interval '6 hours', 'P4', 'Fixture', 0),
      (next_ca, worker, branch_a, shift, business_day, started + interval '6 hours',
       started + interval '12 hours', 'P4', 'Fixture', 0),
      (overdue_ca, worker, branch_a, shift, business_day - 1, started - interval '20 hours',
       started - interval '14 hours', 'P4', 'Fixture', 0);

  select * into overnight from public.phase3_schedule_times(shift, branch_a, date '2030-01-02');
  perform pg_temp.assert((timestamptz '2030-01-02 17:00:00+00' at time zone 'Asia/Ho_Chi_Minh')::date
    = date '2030-01-03' and (timestamptz '2030-01-02 16:59:59+00' at time zone 'Asia/Ho_Chi_Minh')::date
    = date '2030-01-02', 'UTC to Vietnam midnight rollover');
  perform pg_temp.assert(overnight.start_at = timestamptz '2030-01-02 16:30:00+00'
    and overnight.end_at = timestamptz '2030-01-02 22:30:00+00'
    and (overnight.end_at at time zone 'Asia/Ho_Chi_Minh')::date = date '2030-01-03',
    'actual overnight interval generated from shift template');

  perform pg_temp.assert(not exists (
    select 1 from unnest(array['anon','authenticated','service_role']) as roles(role_name)
    cross join unnest(array['INSERT','UPDATE','DELETE','TRUNCATE']) as privileges(privilege_name)
    where has_table_privilege(role_name::name, 'public.attendance_sessions', privilege_name)
  ), 'effective session mutation grants');
  perform pg_temp.assert(not exists (
    select 1 from unnest(array['anon','authenticated']) as roles(role_name)
    where has_schema_privilege(role_name::name, 'private', 'USAGE')
       or has_schema_privilege(role_name::name, 'private', 'CREATE')
  ), 'private schema grants');
  perform pg_temp.assert(not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    cross join unnest(array['anon','authenticated','service_role']) as roles(role_name)
    cross join unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) as privileges(privilege_name)
    where n.nspname = 'private' and c.relkind = 'r' and c.relname like 'attendance_%'
      and has_table_privilege(role_name::name, c.oid, privilege_name)
  ), 'effective private table grants');
  perform pg_temp.assert(not exists (
    select 1 from pg_proc f join pg_namespace n on n.oid = f.pronamespace
    cross join lateral aclexplode(coalesce(f.proacl, acldefault('f', f.proowner))) a
    where n.nspname in ('public', 'private') and f.proname like 'attendance_%'
      and a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ), 'default PUBLIC EXECUTE denial');

  perform pg_temp.assert(not exists (
    select 1 from unnest(array['anon','authenticated']) as roles(role_name)
    cross join unnest(array['public.attendance_submit(uuid,uuid,uuid,text,bytea,bytea)',
      'public.attendance_close_overdue(uuid)']) as routines(signature)
    where has_function_privilege(role_name::name, signature, 'EXECUTE')
  ), 'both internal RPCs denied to both client roles');
  perform pg_temp.assert(not has_table_privilege('service_role', 'private.attendance_verification_results', 'INSERT'),
    'service_role evidence writer');

  attempt := gen_random_uuid();
  begin
    perform public.attendance_submit(worker, attempt, current_ca, 'INVALID', digest);
    raise exception 'invalid input did not raise';
  exception when invalid_parameter_value then null;
  end;
  perform pg_temp.assert(not exists (select 1 from private.attendance_requests
    where actor_uid = worker and idempotency_key = attempt), 'invalid input does not create history');
  response := public.attendance_submit(worker, attempt, current_ca, 'CHECK_OUT', digest);
  perform pg_temp.assert(response->>'reason_code' = 'NO_OPEN_SESSION', 'checkout without check-in');

  update public.branches set wifi_verification_enabled = false where id = branch_a;
  response := public.attendance_submit(worker, gen_random_uuid(), current_ca, 'CHECK_IN', digest);
  perform pg_temp.assert(response->>'reason_code' = 'MANDATORY_IP_UNCONFIGURED', 'disabled IP');
  update public.branches set wifi_verification_enabled = true where id = branch_a;

  update public.employees set start_date = business_day + 1 where user_id = worker;
  response := public.attendance_submit(worker, gen_random_uuid(), current_ca, 'CHECK_IN', digest);
  perform pg_temp.assert(response->>'reason_code' = 'EMPLOYEE_NOT_STARTED', 'future employee start date');
  update public.employees set start_date = business_day where user_id = worker;

  nonce := sha256(convert_to(gen_random_uuid()::text, 'UTF8'));
  digest := sha256(nonce);
  attempt := gen_random_uuid();
  response := public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', digest);
  perform pg_temp.assert(response->>'outcome' = 'PENDING', 'issue missing-evidence challenge');
  response := public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', null, nonce);
  perform pg_temp.assert(response->>'reason_code' = 'VERIFICATION_REQUIRED', 'missing evidence');

  update public.employees set is_active = false where user_id = worker;
  response := public.attendance_submit(worker, gen_random_uuid(), current_ca, 'CHECK_IN', digest);
  perform pg_temp.assert(response->>'reason_code' = 'EMPLOYEE_INACTIVE', 'inactive employee');
  update public.employees set is_active = true where user_id = worker;

  update public.branches set is_active = false where id = branch_a;
  response := public.attendance_submit(worker, gen_random_uuid(), current_ca, 'CHECK_IN', digest);
  perform pg_temp.assert(response->>'reason_code' = 'BRANCH_INACTIVE', 'inactive branch');
  update public.branches set is_active = true where id = branch_a;

  update public.branch_assignments set assigned_at = business_day + 1 where id = assignment;
  response := public.attendance_submit(worker, gen_random_uuid(), current_ca, 'CHECK_IN', digest);
  perform pg_temp.assert(response->>'reason_code' = 'ASSIGNMENT_INVALID', 'future assignment');
  update public.branch_assignments set assigned_at = business_day where id = assignment;

  update public.work_schedules set status = 'CANCELLED', cancelled_at = clock_timestamp(),
    cancelled_by = manager, cancel_reason = 'Fixture cancellation' where id = next_ca;
  response := public.attendance_submit(worker, gen_random_uuid(), next_ca, 'CHECK_IN', digest);
  perform pg_temp.assert(response->>'reason_code' = 'SCHEDULE_CANCELLED', 'cancelled schedule');
  update public.work_schedules set status = 'SCHEDULED', cancelled_at = null,
    cancelled_by = null, cancel_reason = null where id = next_ca;

  attempt := gen_random_uuid();
  response := public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', null, nonce);
  perform pg_temp.assert(response->>'reason_code' = 'CHALLENGE_UNAVAILABLE' and not exists (
    select 1 from private.attendance_requests where actor_uid = worker and idempotency_key = attempt
  ), 'finalization without issuance does not create history');

  nonce := sha256(convert_to(gen_random_uuid()::text, 'UTF8'));
  attempt := gen_random_uuid();
  response := public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', sha256(nonce));
  challenge := (response->>'challenge_id')::uuid;
  perform pg_temp.assert((public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', null,
    sha256(nonce))->>'reason_code') = 'CHALLENGE_UNAVAILABLE', 'invalid nonce');
  perform pg_temp.assert((public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN',
    sha256(sha256(nonce)))->>'reason_code') = 'CHALLENGE_UNAVAILABLE', 'invalid digest retry');
  perform pg_temp.assert(response = public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', sha256(nonce)),
    'invalid proof preserves pending challenge');
  update private.attendance_challenges set issued_at = issued_at - interval '10 minutes',
    expires_at = expires_at - interval '10 minutes' where id = (response->>'challenge_id')::uuid;
  response := public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', null, nonce);
  perform pg_temp.assert(response->>'reason_code' = 'CHALLENGE_EXPIRED', 'expired challenge');
  perform pg_temp.assert(response = public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', sha256(nonce)),
    'expired challenge key cannot be reissued');

  nonce := sha256(convert_to(gen_random_uuid()::text, 'UTF8'));
  attempt := gen_random_uuid();
  response := public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', sha256(nonce));
  challenge := (response->>'challenge_id')::uuid;
  delete from private.attendance_challenges where id = challenge;
  response := public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', null, nonce);
  perform pg_temp.assert(response->>'reason_code' = 'CHALLENGE_UNAVAILABLE' and response ? 'decided_at'
    and response = public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', sha256(nonce)),
    'missing pending challenge finalized without replacement');

  nonce := sha256(convert_to(gen_random_uuid()::text, 'UTF8'));
  attempt := gen_random_uuid();
  perform public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', sha256(nonce));
  select * into original_schedule from public.work_schedules where id = current_ca;
  select * into branch_snapshot from public.branches where id = branch_a;
  modified_schedule := original_schedule;
  modified_schedule.shift_code_snapshot := 'Code only';
  perform pg_temp.assert(private.attendance_context_digest(original_schedule, branch_snapshot, assignment)
    <> private.attendance_context_digest(modified_schedule, branch_snapshot, assignment), 'bind shift code');
  modified_schedule := original_schedule;
  modified_schedule.shift_name_snapshot := 'Name only';
  perform pg_temp.assert(private.attendance_context_digest(original_schedule, branch_snapshot, assignment)
    <> private.attendance_context_digest(modified_schedule, branch_snapshot, assignment), 'bind shift name');
  modified_schedule := original_schedule;
  modified_schedule.break_minutes_snapshot := 10;
  perform pg_temp.assert(private.attendance_context_digest(original_schedule, branch_snapshot, assignment)
    <> private.attendance_context_digest(modified_schedule, branch_snapshot, assignment), 'bind shift break');
  update public.work_schedules set shift_code_snapshot = 'P4-UPDATED',
    shift_name_snapshot = 'Updated fixture', break_minutes_snapshot = 10 where id = current_ca;
  response := public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', null, nonce);
  perform pg_temp.assert(response->>'reason_code' = 'VERIFICATION_CONTEXT_CHANGED', 'changed schedule snapshot');

  nonce := sha256(convert_to(gen_random_uuid()::text, 'UTF8'));
  attempt := gen_random_uuid();
  perform public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', sha256(nonce));
  insert into private.attendance_policy_versions
    select 2, clock_timestamp(), business_timezone, early_in_minutes, late_in_minutes, last_in_minutes,
      checkout_minutes, challenge_seconds, gps_seconds, gps_accuracy_m, provider_seconds, idempotency_days
    from private.attendance_policy_versions where version = 1;
  response := public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', null, nonce);
  perform pg_temp.assert(response->>'reason_code' = 'VERIFICATION_CONTEXT_CHANGED'
    and not (response ? 'decision_policy_version') and exists (
    select 1 from private.attendance_requests r join private.attendance_challenges c on c.request_id = r.id
    where r.actor_uid = worker and r.idempotency_key = attempt and r.issuance_policy_version = 1
      and r.decision_policy_version = 2 and c.consumed_at is not null
  ), 'policy changed between issuance and decision');

  insert into private.attendance_trusted_verifiers(verifier_id, factor)
    select 'local-only', factor from unnest(array['GPS', 'PUBLIC_IPV4', 'FACE_1_TO_1', 'LIVENESS']) factor;
  foreach mode in array array['GPS', 'PUBLIC_IPV4', 'FACE_1_TO_1', 'LIVENESS', 'EXPIRED'] loop
    nonce := sha256(convert_to(gen_random_uuid()::text, 'UTF8'));
    attempt := gen_random_uuid();
    response := public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', sha256(nonce));
    challenge := (response->>'challenge_id')::uuid;
    perform pg_temp.evidence(challenge, mode);
    perform pg_sleep(0.002);
    response := public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', null, nonce);
    perform pg_temp.assert(response->>'reason_code' = 'VERIFICATION_REQUIRED', 'invalid evidence ' || mode);
  end loop;

  -- Test on either side of wall-clock boundaries with a one-minute margin.
  foreach test_offset in array array[16, 14, -4, -6, -59, -61] loop
    begin
      boundary_start := clock_timestamp() + make_interval(mins => test_offset);
      update public.work_schedules set scheduled_start_at = boundary_start,
        scheduled_end_at = boundary_start + interval '2 hours' where id = current_ca;
      nonce := sha256(convert_to(gen_random_uuid()::text, 'UTF8'));
      attempt := gen_random_uuid();
      response := public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', sha256(nonce));
      if test_offset in (16, -61) then
        perform pg_temp.assert(response->>'reason_code' = 'CHECK_IN_WINDOW', 'outside check-in window');
      else
        perform pg_temp.evidence((response->>'challenge_id')::uuid);
        response := public.attendance_submit(worker, attempt, current_ca, 'CHECK_IN', null, nonce);
        expected_timing := case when test_offset > 0 then 'EARLY_IN'
          when test_offset = -4 then 'ON_TIME' else 'LATE_IN' end;
        perform pg_temp.assert(response->>'reason_code' = 'CHECKED_IN' and exists (
          select 1 from public.attendance_sessions where schedule_id = current_ca and check_in_timing = expected_timing
        ), 'inside check-in window and correct classification');
      end if;
      raise exception using errcode = 'P4001', message = 'rollback isolated wall-clock case';
    exception when sqlstate 'P4001' then null;
    end;
  end loop;

  insert into public.attendance_sessions(schedule_id, employee_id, branch_id, original_assignment_id,
    state, checked_in_at, checkout_deadline_at, policy_version, check_in_timing)
    values (overdue_ca, worker, branch_a, assignment, 'OPEN', started - interval '20 hours',
      overdue_deadline, 1, 'ON_TIME');
  perform private.attendance_lock_actor(worker);
  perform pg_temp.assert(private.attendance_close_overdue_locked(worker, overdue_deadline) = 0,
    'closure must not win at inclusive checkout deadline');
  begin
    perform pg_temp.assert(private.attendance_close_overdue_locked(worker, overdue_deadline + interval '1 microsecond') = 1,
      'closure allowed one microsecond after deadline');
    raise exception using errcode = 'P4001', message = 'rollback isolated overdue boundary case';
  exception when sqlstate 'P4001' then null;
  end;

  nonce := sha256(convert_to(gen_random_uuid()::text, 'UTF8'));
  digest := sha256(nonce);
  response := public.attendance_submit(worker, checkin_key, current_ca, 'CHECK_IN', digest);
  challenge := (response->>'challenge_id')::uuid;
  perform pg_temp.assert(response = public.attendance_submit(worker, checkin_key, current_ca, 'CHECK_IN', digest),
    'pending retry');
  perform pg_temp.assert((public.attendance_submit(worker, checkin_key, next_ca, 'CHECK_IN', digest)
    ->>'reason_code') = 'IDEMPOTENCY_CONFLICT', 'different intent');
  perform pg_temp.assert(exists (select 1 from public.attendance_sessions where schedule_id = overdue_ca
    and state = 'MISSING_CHECKOUT' and checked_out_at is null), 'reconcile prior open');

  perform pg_temp.evidence(challenge);
  create trigger attendance_test_failure before insert on private.attendance_session_audit
    for each row execute function pg_temp.force_audit_failure();
  begin
    perform public.attendance_submit(worker, checkin_key, current_ca, 'CHECK_IN', null, nonce);
    raise exception 'expected audit failure did not occur';
  exception when raise_exception then
    if sqlerrm <> 'forced audit failure' then raise; end if;
  end;
  drop trigger attendance_test_failure on private.attendance_session_audit;

  perform pg_temp.assert(not exists (select 1 from public.attendance_sessions where schedule_id = current_ca),
    'session rollback');
  perform pg_temp.assert(exists (select 1 from private.attendance_challenges c
    join private.attendance_requests r on r.id = c.request_id
    where c.id = challenge and c.consumed_at is null and r.outcome = 'PENDING'), 'challenge/request rollback');

  response := public.attendance_submit(worker, checkin_key, current_ca, 'CHECK_IN', null, nonce);
  perform pg_temp.assert(response->>'reason_code' = 'CHECKED_IN', 'check-in');
  perform pg_temp.assert(response = public.attendance_submit(worker, checkin_key, current_ca, 'CHECK_IN', null, nonce),
    'final retry');
  perform pg_temp.assert((public.attendance_submit(worker, checkin_key, current_ca, 'CHECK_OUT', null, nonce)
    ->>'reason_code') = 'IDEMPOTENCY_CONFLICT', 'replay under another action');
  perform pg_temp.assert((select count(*) from private.attendance_session_audit
    where schedule_id = current_ca and event_type = 'CHECKED_IN') = 1, 'no duplicate accepted audit');
  perform pg_temp.assert((public.attendance_submit(worker, gen_random_uuid(), current_ca, 'CHECK_IN', sha256(nonce))
    ->>'reason_code') = 'ALREADY_CHECKED_IN', 'repeated check-in');
  perform pg_temp.assert((public.attendance_submit(worker, gen_random_uuid(), next_ca, 'CHECK_IN', sha256(nonce))
    ->>'reason_code') = 'OTHER_SESSION_OPEN', 'adjacent shift open conflict');

  begin
    update public.work_schedules set note = 'must fail' where id = current_ca;
    raise exception 'schedule guard did not fire';
  exception when check_violation then
    if sqlerrm <> 'Schedule already has attendance' then raise; end if;
  end;

  update public.branch_assignments set ended_at = business_day where id = assignment;
  insert into public.branch_assignments(user_id, branch_id, assigned_at) values (worker, branch_b, business_day);
  nonce := sha256(convert_to(gen_random_uuid()::text, 'UTF8'));
  response := public.attendance_submit(worker, checkout_key, current_ca, 'CHECK_OUT', sha256(nonce));
  checkout_challenge := (response->>'challenge_id')::uuid;

  begin
    perform pg_temp.evidence(checkout_challenge, 'PASS', challenge::text);
    raise exception 'provider replay accepted';
  exception when unique_violation then null;
  end;

  perform pg_temp.evidence(checkout_challenge);
  response := public.attendance_submit(worker, checkout_key, current_ca, 'CHECK_OUT', null, nonce);
  perform pg_temp.assert(response->>'reason_code' = 'CHECKED_OUT', 'checkout after transfer');
  perform pg_temp.assert(exists (select 1 from public.attendance_sessions where schedule_id = current_ca
    and original_assignment_id = assignment and branch_id = branch_a and check_out_timing = 'EARLY_OUT'),
    'preserved original assignment and checkout timing');
  perform pg_temp.assert((public.attendance_submit(worker, gen_random_uuid(), current_ca, 'CHECK_OUT', sha256(nonce))
    ->>'reason_code') = 'ALREADY_CHECKED_OUT', 'repeated checkout');

  perform pg_temp.assert(exists (
    select 1 from private.attendance_requests where actor_uid = worker and idempotency_key = checkin_key
      and issuance_policy_version = 2 and decision_policy_version = 2 and outcome = 'ACCEPTED'
  ), 'accepted request policy attribution');
  begin
    update private.attendance_requests set decision_policy_version = 1
      where actor_uid = worker and idempotency_key = checkin_key;
    raise exception 'finalized policy attribution changed';
  exception when check_violation then
    if sqlerrm <> 'Attendance history is immutable' then raise; end if;
  end;

  attempt := gen_random_uuid();
  response := public.attendance_submit(manager, attempt, gen_random_uuid(), 'CHECK_OUT', sha256(nonce));
  perform pg_temp.assert(response->>'reason_code' = 'SCHEDULE_UNAVAILABLE' and exists (
    select 1 from private.attendance_requests where actor_uid = manager and idempotency_key = attempt
      and branch_id is null and issuance_policy_version is null and decision_policy_version = 2
  ), 'pre-issuance denial policy attribution');
  perform public.attendance_submit(worker, gen_random_uuid(), gen_random_uuid(), 'CHECK_IN', sha256(nonce));

  perform set_config('request.jwt.claim.sub', manager::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', manager)::text, true);
  set local role authenticated;
  if not exists (select 1 from public.attendance_sessions where schedule_id = current_ca) then
    raise exception 'historical manager scope after transfer';
  end if;
  if (select count(*) from public.attendance_read_requests() where branch_id is null) <> 1
    or not exists (select 1 from public.attendance_read_requests() where branch_id is null and action = 'CHECK_OUT') then
    raise exception 'manager branchless self audit or other branchless leak';
  end if;
  reset role;

  update public.branch_assignments set ended_at = business_day where user_id = manager;
  insert into public.branch_assignments(user_id, branch_id, assigned_at) values (manager, branch_b, business_day);
  set local role authenticated;
  if exists (select 1 from public.attendance_read_requests() where branch_id = branch_a)
    or (select count(*) from public.attendance_read_requests() where branch_id is null) <> 1 then
    raise exception 'transferred manager request scope';
  end if;
  reset role;
  update public.employees set is_active = false where user_id = manager;
  set local role authenticated;
  if (select count(*) from public.attendance_read_requests()) <> 1
    or not exists (select 1 from public.attendance_read_requests() where branch_id is null and action = 'CHECK_OUT') then
    raise exception 'inactive manager should read only their own request';
  end if;
  reset role;

  update public.employees set is_active = false where user_id = worker;
  perform set_config('request.jwt.claim.sub', worker::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', worker)::text, true);
  set local role authenticated;
  if not exists (select 1 from public.attendance_sessions where schedule_id = current_ca) then
    raise exception 'deactivated employee self history';
  end if;
  reset role;
end;
$$;
rollback;
