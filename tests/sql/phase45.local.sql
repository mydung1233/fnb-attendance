begin;
\ir phase4a.fresh.sql

do $$
declare
  worker uuid := gen_random_uuid();
  manager uuid := gen_random_uuid();
  branch uuid := gen_random_uuid();
  shift uuid := gen_random_uuid();
  schedule uuid := gen_random_uuid();
  future_shift uuid := gen_random_uuid();
  old_shift uuid := gen_random_uuid();
  overnight_shift uuid := gen_random_uuid();
  target_schedule uuid;
  actor uuid;
  assignment uuid;
  manager_assignment uuid;
  attempt uuid;
  challenge uuid;
  response jsonb;
  action text;
  nonce bytea;
  request_id uuid;
  mark timestamptz := clock_timestamp();
  work_day date := (mark at time zone 'Asia/Ho_Chi_Minh')::date;
  mode text;
begin
  insert into auth.users(id, email) values (worker, 'worker@example.test'), (manager, 'manager@example.test');
  update public.profiles set role = 'MANAGER' where id = manager;
  insert into public.employees(user_id, employee_code, employment_type, start_date)
    values (worker, 'WORKER', 'FULL_TIME', work_day - 1), (manager, 'MANAGER', 'FULL_TIME', work_day - 1);
  insert into public.branches(id, branch_code, name, latitude, longitude, wifi_public_ipv4, wifi_verification_enabled)
    values (branch, 'LOCAL', 'Fixture', 10, 106, '8.8.8.8', true);
  insert into public.branch_assignments(user_id, branch_id, assigned_at)
    values (worker, branch, work_day - 1) returning id into assignment;
  insert into public.branch_assignments(user_id, branch_id, assigned_at)
    values (manager, branch, work_day - 1) returning id into manager_assignment;
  insert into public.shifts(id, branch_id, code, name, start_time, end_time)
    values (shift, branch, 'TEST', 'Night fixture', '23:30', '05:30');
  insert into public.work_schedules(id, employee_id, branch_id, shift_id, work_date, scheduled_start_at,
    scheduled_end_at, shift_code_snapshot, shift_name_snapshot, break_minutes_snapshot)
    values (schedule, worker, branch, shift, work_day, mark - interval '10 minutes', mark + interval '6 hours', 'TEST', 'Fixture', 0),
      (future_shift, worker, branch, shift, work_day + 1, mark + interval '1 day', mark + interval '30 hours', 'TEST', 'Fixture', 0),
      (old_shift, worker, branch, shift, work_day - 2, mark - interval '2 days', mark - interval '42 hours', 'TEST', 'Fixture', 0),
      (overnight_shift, manager, branch, shift, work_day - 1,
        (work_day - 1 + time '23:30') at time zone 'Asia/Ho_Chi_Minh',
        (work_day + time '05:30') at time zone 'Asia/Ho_Chi_Minh', 'TEST', 'Overnight fixture', 0);
  if not exists (select from public.phase3_schedule_times(shift, branch, date '2030-01-02')
      where end_at - start_at = interval '6 hours' and (end_at at time zone 'Asia/Ho_Chi_Minh')::date = date '2030-01-03') then
    raise exception 'overnight shift failed';
  end if;
  if to_regprocedure('public.attendance_submit(uuid,uuid,uuid,text,bytea,bytea)') is not null
    or exists (
      select from unnest(array['anon', 'authenticated', 'service_role', 'authenticator']) r(role_name)
      where has_function_privilege(r.role_name, 'private.attendance_finalize_with_peer(uuid,uuid,uuid,text,bytea,inet,timestamptz)', 'EXECUTE')
         or has_function_privilege(r.role_name, 'private.attendance_submit(uuid,uuid,uuid,text,bytea,bytea)', 'EXECUTE')
         or has_function_privilege(r.role_name, 'public.attendance_close_overdue(uuid)', 'EXECUTE')
    ) then
    raise exception 'legacy or new remote submission remains accessible';
  end if;
  insert into public.attendance_sessions(schedule_id, employee_id, branch_id, original_assignment_id,
    state, checked_in_at, checkout_deadline_at, policy_version, check_in_timing)
    values (old_shift, worker, branch, assignment, 'OPEN', mark - interval '2 days', mark - interval '40 hours', 1, 'ON_TIME'),
      (overnight_shift, manager, branch, manager_assignment, 'OPEN',
        (work_day - 1 + time '23:30') at time zone 'Asia/Ho_Chi_Minh', mark + interval '1 hour', 1, 'ON_TIME');
  insert into private.attendance_trusted_verifiers values ('direct-https-peer', 'PUBLIC_IPV4'),
    ('local-fixture', 'GPS'), ('local-fixture', 'FACE_1_TO_1'), ('local-fixture', 'LIVENESS');
  foreach mode in array array['GPS', 'FACE_1_TO_1', 'LIVENESS', 'CHECK_IN', 'CHECK_OUT', 'OVERNIGHT'] loop
    action := case when mode in ('CHECK_OUT', 'OVERNIGHT') then 'CHECK_OUT' else 'CHECK_IN' end;
    actor := case when mode = 'OVERNIGHT' then manager else worker end;
    target_schedule := case when mode = 'OVERNIGHT' then overnight_shift else schedule end;
    attempt := gen_random_uuid();
    nonce := sha256(convert_to(attempt::text, 'UTF8'));
    response := private.attendance_submit(actor, attempt, target_schedule, action, sha256(nonce), null);
    select c.id into strict challenge from private.attendance_challenges c
      join private.attendance_requests r on r.id = c.request_id where r.idempotency_key = attempt;
    insert into private.attendance_provider_transactions values (challenge, 'local-fixture', challenge::text);
    insert into private.attendance_verification_results(challenge_id, factor, verifier_id, verdict, verified_at, valid_until,
      gps_sample_at, gps_distance_m, gps_accuracy_m, provider_challenge_id)
    select c.id, f.factor, 'local-fixture', 'PASS', c.issued_at, c.issued_at + interval '30 seconds',
      case when f.factor = 'GPS' then c.issued_at end, case when f.factor = 'GPS' then 70 end,
      case when f.factor = 'GPS' then 30 end, case when f.factor <> 'GPS' then c.id end
      from private.attendance_challenges c cross join unnest(array['GPS','FACE_1_TO_1','LIVENESS']) f(factor)
      where c.id = challenge and f.factor <> mode;
    response := private.attendance_finalize_with_peer(actor, attempt, target_schedule, action, nonce, null, clock_timestamp());
    if response->>'reason_code' is distinct from 'PUBLIC_IPV4_TRUST_NOT_ESTABLISHED' then raise exception 'missing IP accepted'; end if;
    response := private.attendance_finalize_with_peer(actor, attempt, target_schedule, action, nonce, '192.168.1.1', clock_timestamp());
    if response->>'reason_code' is distinct from 'PUBLIC_IPV4_TRUST_NOT_ESTABLISHED' then raise exception 'private IP accepted'; end if;
    response := private.attendance_finalize_with_peer(actor, attempt, target_schedule, action, nonce, '8.8.4.4', clock_timestamp());
    if response->>'reason_code' is distinct from 'IP_MISMATCH' then raise exception 'mismatched IP accepted'; end if;
    response := private.attendance_finalize_with_peer(actor, attempt, target_schedule, action, sha256(nonce), '8.8.8.8', clock_timestamp());
    if response->>'reason_code' is distinct from 'CHALLENGE_UNAVAILABLE'
      or exists (select from private.attendance_challenges where id = challenge and consumed_at is not null) then
      raise exception 'blocked request consumed a challenge or accepted the wrong nonce';
    end if;
    response := private.attendance_finalize_with_peer(actor, attempt, target_schedule, action, nonce, '8.8.8.8', clock_timestamp());
    if mode in ('GPS','FACE_1_TO_1','LIVENESS') then
      if response->>'reason_code' is distinct from 'VERIFICATION_REQUIRED' then raise exception 'missing factor accepted: %', mode; end if;
    elsif response->>'outcome' is distinct from 'ACCEPTED' then
      raise exception 'attendance failed: %', response;
    end if;
    if not exists (select from private.attendance_challenges where id = challenge and consumed_at is not null) then
      raise exception 'challenge was not consumed';
    end if;
    if response is distinct from private.attendance_finalize_with_peer(actor, attempt, target_schedule, action, nonce, null, clock_timestamp()) then
      raise exception 'terminal retry changed result';
    end if;
  end loop;
  response := private.attendance_submit(worker, gen_random_uuid(), schedule, 'CHECK_IN', sha256(nonce), null);
  if response->>'reason_code' is distinct from 'ALREADY_CHECKED_IN' then raise exception 'second check-in accepted'; end if;
  response := private.attendance_submit(worker, gen_random_uuid(), schedule, 'CHECK_OUT', sha256(nonce), null);
  if response->>'reason_code' is distinct from 'ALREADY_CHECKED_OUT' then raise exception 'second check-out accepted'; end if;
  if not exists (select from public.attendance_sessions where schedule_id = schedule and state = 'COMPLETED'
    and check_in_timing = 'LATE_IN' and check_out_timing = 'EARLY_OUT')
    or not exists (select from public.attendance_sessions where schedule_id = old_shift and state = 'MISSING_CHECKOUT')
    or not exists (select from public.attendance_sessions where schedule_id = overnight_shift and state = 'COMPLETED'
      and (checked_in_at at time zone 'Asia/Ho_Chi_Minh')::date = work_day - 1
      and (checked_out_at at time zone 'Asia/Ho_Chi_Minh')::date = work_day)
    or (select count(*) from private.attendance_session_audit where schedule_id = schedule) <> 2 then
    raise exception 'attendance timing, overdue or duplicate regression';
  end if;
  perform set_config('request.jwt.claim.sub', worker::text, true);
  request_id := public.employee_request_create(future_shift, 'LEAVE', 'Fixture leave');
  begin
    perform public.employee_request_create(future_shift, 'LEAVE', 'Duplicate fixture');
    raise exception 'duplicate request succeeded';
  exception when unique_violation then null;
  end;
  begin
    perform public.employee_request_decide(request_id, true);
    raise exception 'self approval succeeded';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', manager::text, true);
  set local role authenticated;
  if not exists (select from public.employee_requests where id = request_id and status = 'PENDING') then
    raise exception 'manager cannot read a pending branch request';
  end if;
  perform public.employee_request_decide(request_id, true);
  if not exists (select from public.employee_requests where id = request_id and status = 'APPROVED' and decided_by = manager) then
    raise exception 'manager approval failed';
  end if;
  reset role;
  begin
    perform public.employee_request_decide(request_id, false);
    raise exception 'second decision succeeded';
  exception when serialization_failure then null;
  end;
  perform set_config('request.jwt.claim.sub', worker::text, true);
  request_id := public.employee_request_create(old_shift, 'ADJUSTMENT', 'Fixture correction',
    mark - interval '2 days', mark - interval '42 hours');
  perform set_config('request.jwt.claim.sub', manager::text, true);
  perform public.employee_request_decide(request_id, false);
  if not exists (select from public.employee_requests where id = request_id and status = 'REJECTED' and decided_by = manager) then
    raise exception 'manager rejection failed';
  end if;
end;
$$;

rollback;
