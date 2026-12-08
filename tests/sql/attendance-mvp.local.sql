begin;

do $$
declare
  actor uuid := gen_random_uuid();
  branch uuid := gen_random_uuid();
  shift uuid := gen_random_uuid();
  schedule uuid := gen_random_uuid();
  attempt uuid;
  nonce bytea;
  reply jsonb;
  mode text;
  action text;
  expected text;
  mark timestamptz := clock_timestamp();
  work_day date := (mark at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if exists (select from auth.users) or exists (select from public.branches) then
    raise exception 'MVP fixture requires an empty database';
  end if;
  insert into auth.users(id, email) values (actor, 'mvp@example.test');
  insert into public.employees(user_id, employee_code, employment_type, start_date)
    values (actor, 'MVP', 'FULL_TIME', work_day - 1);
  insert into public.branches(id, branch_code, name, latitude, longitude, wifi_public_ipv4, wifi_verification_enabled)
    values (branch, 'MVP', 'Fixture', 10, 106, '8.8.8.8', true);
  insert into public.branch_assignments(user_id, branch_id, assigned_at) values (actor, branch, work_day - 1);
  insert into public.shifts(id, branch_id, code, name, start_time, end_time)
    values (shift, branch, 'MVP', 'Fixture', '08:00', '16:00');
  insert into public.work_schedules(id, employee_id, branch_id, shift_id, work_date, scheduled_start_at, scheduled_end_at,
    shift_code_snapshot, shift_name_snapshot, break_minutes_snapshot)
    values (schedule, actor, branch, shift, work_day, mark - interval '10 minutes', mark + interval '5 hours', 'MVP', 'Fixture', 0);
  insert into biometric_private.face_enrollments(employee_id, template, model, detector, preprocessing_version,
    consent_version, consented_at) values (actor, array_fill(1::real, array[512]), 'Facenet512', 'yunet',
      'deepface-0.0.103-align-base-v1', 'face-enrollment-v1', transaction_timestamp());

  if exists (select from unnest(array['anon','authenticated','service_role','authenticator']) r(name)
    where has_function_privilege(r.name, 'biometric_private.attendance_mvp_begin(uuid,uuid,uuid,text,bytea)', 'EXECUTE')
      or has_function_privilege(r.name, 'biometric_private.attendance_mvp_finish(uuid,uuid,uuid,text,bytea,bigint,text,double precision,double precision,double precision,timestamptz,boolean)', 'EXECUTE'))
    or has_function_privilege('face_enrollment_executor', 'private.attendance_finalize_with_peer(uuid,uuid,uuid,text,bytea,inet,timestamptz)', 'EXECUTE') then
    raise exception 'MVP or strict attendance grant leaked';
  end if;
  foreach mode in array array['MISSING', 'PRIVATE', 'INVALID', 'MISMATCH', 'RADIUS', 'MOCKED', 'STALE', 'REVISION', 'ACCEPTED', 'CHECK_OUT'] loop
    attempt := gen_random_uuid();
    nonce := sha256(convert_to(attempt::text, 'UTF8'));
    action := case when mode = 'CHECK_OUT' then mode else 'CHECK_IN' end;
    set local role face_enrollment_executor;
    reply := biometric_private.attendance_mvp_begin(actor, attempt, schedule, action, nonce);
    if reply->>'outcome' is distinct from 'PENDING' then raise exception 'MVP challenge failed: %', reply; end if;
    reply := biometric_private.attendance_mvp_finish(actor, attempt, schedule, action, nonce,
      case when mode = 'REVISION' then 99 else 0 end,
      case mode when 'MISSING' then null when 'PRIVATE' then '192.168.1.1' when 'INVALID' then '999.8.8.8'
        when 'MISMATCH' then '8.8.4.4' else '8.8.8.8' end,
      case when mode = 'RADIUS' then 11 else 10 end, 106, 10,
      case when mode = 'STALE' then mark - interval '31 seconds' else clock_timestamp() end,
      mode = 'MOCKED');
    expected := case mode
      when 'MISSING' then 'IP_OBSERVATION_INVALID' when 'PRIVATE' then 'IP_OBSERVATION_INVALID'
      when 'INVALID' then 'IP_OBSERVATION_INVALID' when 'MISMATCH' then 'IP_MISMATCH'
      when 'RADIUS' then 'GPS_OUTSIDE_RADIUS' when 'MOCKED' then 'GPS_MOCKED'
      when 'STALE' then 'GPS_INVALID_SAMPLE' when 'REVISION' then 'ENROLLMENT_CHANGED' end;
    if expected is not null and reply->>'reason_code' is distinct from expected then
      raise exception 'MVP % expected %, got %', mode, expected, reply;
    elsif expected is null then
      if reply->>'outcome' is distinct from 'ACCEPTED' then raise exception 'MVP attendance failed: %', reply; end if;
      if reply is distinct from biometric_private.attendance_mvp_finish(actor, attempt, schedule, action, nonce, 0,
          '8.8.8.8', 10, 106, 10, clock_timestamp(), false) then
        raise exception 'MVP replay changed the decision';
      end if;
    end if;
    reset role;
  end loop;
  if (select count(*) from private.attendance_verification_results where factor = 'PUBLIC_IPV4'
      and verifier_id = 'mvp-device-ipify' and ipv4_evidence_source = 'CLIENT_REPORTED') <> 2
    or (select count(*) from private.attendance_challenges where consumed_at is not null) <> 2
    or not exists (select from public.attendance_sessions where schedule_id = schedule and state = 'COMPLETED'
      and check_in_timing = 'LATE_IN' and check_out_timing = 'EARLY_OUT') then
    raise exception 'MVP evidence, consumption or timing regression';
  end if;
end;
$$;

rollback;
