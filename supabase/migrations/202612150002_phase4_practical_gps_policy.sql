begin;

-- Relax attendance GPS validation to tolerate real-world indoor / Wi-Fi / laptop
-- accuracy (<= 200m), minor client-server clock skew (<= 5s), and recent cached
-- fixes (within 30s), while enforcing geofence radius against branch coordinates.
create or replace function private.attendance_submit(
  p_actor_uid uuid, p_idempotency_key uuid, p_schedule_id uuid, p_action text,
  p_nonce_digest bytea default null, p_nonce bytea default null
)
returns jsonb language plpgsql security definer set search_path = pg_catalog
set timezone = 'UTC' as $$
declare
  req private.attendance_requests%rowtype;
  challenge private.attendance_challenges%rowtype;
  policy private.attendance_policy_versions%rowtype;
  schedule public.work_schedules%rowtype;
  branch public.branches%rowtype;
  employee public.employees%rowtype;
  session public.attendance_sessions%rowtype;
  actor_role public.app_role;
  assignment_id uuid;
  branch_id_before uuid;
  now_at timestamptz;
  business_date date;
  intent bytea;
  denial text;
  context_digest bytea;
  timing text;
  valid_factors integer;
  existing_request boolean;
begin
  if p_actor_uid is null or p_idempotency_key is null or p_schedule_id is null
    or p_action is null or p_action not in ('CHECK_IN', 'CHECK_OUT')
    or (p_nonce_digest is null) = (p_nonce is null)
    or (p_nonce_digest is not null and octet_length(p_nonce_digest) <> 32)
    or (p_nonce is not null and octet_length(p_nonce) <> 32) then
    raise exception 'Invalid attendance request' using errcode = '22023';
  end if;
  intent := sha256(convert_to(jsonb_build_array(p_schedule_id, p_action)::text, 'UTF8'));

  perform private.attendance_lock_actor(p_actor_uid);
  select * into req from private.attendance_requests
    where actor_uid = p_actor_uid and idempotency_key = p_idempotency_key;
  existing_request := found;
  if existing_request and req.intent_digest <> intent then
    return jsonb_build_object('outcome', 'REJECTED', 'reason_code', 'IDEMPOTENCY_CONFLICT');
  end if;
  if existing_request and req.outcome <> 'PENDING' then return private.attendance_response(req); end if;
  if not existing_request and p_nonce_digest is null then
    return jsonb_build_object('outcome', 'REJECTED', 'reason_code', 'CHALLENGE_UNAVAILABLE');
  end if;

  select branch_id into branch_id_before from public.work_schedules
    where id = p_schedule_id and employee_id = p_actor_uid;
  if found then
    select * into branch from public.branches where id = branch_id_before for no key update;
    select * into schedule from public.work_schedules
      where id = p_schedule_id and employee_id = p_actor_uid and branch_id = branch_id_before for update;
  end if;

  select role into actor_role from public.profiles where id = p_actor_uid;
  select * into employee from public.employees where user_id = p_actor_uid;
  select * into session from public.attendance_sessions
    where schedule_id = schedule.id and employee_id = p_actor_uid for update;
  if existing_request then
    select * into req from private.attendance_requests where id = req.id for update;
    select * into challenge from private.attendance_challenges where request_id = req.id for update;
  end if;

  now_at := clock_timestamp();
  select * into strict policy from private.attendance_policy_versions
    where effective_at <= now_at order by effective_at desc limit 1;
  business_date := (now_at at time zone policy.business_timezone)::date;

  if existing_request and (challenge.id is null or challenge.consumed_at is not null) then
    -- Inconsistent pending state cannot issue a replacement or authorize attendance.
    denial := 'CHALLENGE_UNAVAILABLE';
  elsif existing_request and challenge.nonce_digest is distinct from
    coalesce(p_nonce_digest, sha256(p_nonce)) then
    return jsonb_build_object('outcome', 'REJECTED', 'reason_code', 'CHALLENGE_UNAVAILABLE');
  elsif existing_request and now_at >= challenge.expires_at then
    denial := 'CHALLENGE_EXPIRED';
  elsif existing_request and p_nonce_digest is not null then
    return private.attendance_response(req);
  elsif existing_request and challenge.policy_version is distinct from policy.version then
    denial := 'VERIFICATION_CONTEXT_CHANGED';
  elsif schedule.id is null or actor_role is null or actor_role not in ('EMPLOYEE', 'MANAGER') then
    denial := 'SCHEDULE_UNAVAILABLE';
  elsif schedule.status <> 'SCHEDULED' then denial := 'SCHEDULE_CANCELLED';
  elsif not isfinite(schedule.scheduled_start_at) or not isfinite(schedule.scheduled_end_at) then
    denial := 'SCHEDULE_UNAVAILABLE';
  elsif employee.is_active is distinct from true then denial := 'EMPLOYEE_INACTIVE';
  elsif branch.is_active is distinct from true then denial := 'BRANCH_INACTIVE';
  elsif p_action = 'CHECK_IN' then
    perform private.attendance_close_overdue_locked(p_actor_uid, now_at);
    select a.id into assignment_id from public.branch_assignments a
      where a.user_id = p_actor_uid and a.branch_id = schedule.branch_id
        and a.ended_at is null and a.assigned_at <= business_date;
    if employee.start_date > business_date then denial := 'EMPLOYEE_NOT_STARTED';
    elsif assignment_id is null then denial := 'ASSIGNMENT_INVALID';
    elsif session.schedule_id is not null then denial := 'ALREADY_CHECKED_IN';
    elsif exists (select 1 from public.attendance_sessions
      where employee_id = p_actor_uid and state = 'OPEN') then denial := 'OTHER_SESSION_OPEN';
    elsif now_at < schedule.scheduled_start_at - make_interval(mins => policy.early_in_minutes)
      or now_at > schedule.scheduled_start_at + make_interval(mins => policy.last_in_minutes)
      or now_at >= schedule.scheduled_end_at then denial := 'CHECK_IN_WINDOW';
    end if;
  else
    assignment_id := session.original_assignment_id;
    if session.state = 'COMPLETED' then denial := 'ALREADY_CHECKED_OUT';
    elsif session.state = 'MISSING_CHECKOUT' then denial := 'CHECKOUT_DEADLINE';
    elsif session.schedule_id is null then denial := 'NO_OPEN_SESSION';
    elsif now_at > session.checkout_deadline_at then
      perform private.attendance_close_overdue_locked(p_actor_uid, now_at);
      denial := 'CHECKOUT_DEADLINE';
    elsif now_at <= session.checked_in_at then denial := 'CHECK_OUT_WINDOW';
    end if;
  end if;

  if not existing_request then
    insert into private.attendance_requests(actor_uid, idempotency_key, intent_digest, action,
      schedule_id, branch_id, received_at, issuance_policy_version,
      decision_policy_version, decided_at, outcome, reason_code)
    values (p_actor_uid, p_idempotency_key, intent, p_action,
      case when denial is distinct from 'SCHEDULE_UNAVAILABLE' then schedule.id end,
      case when denial is distinct from 'SCHEDULE_UNAVAILABLE' then schedule.branch_id end, now_at,
      case when denial is null then policy.version end,
      case when denial is not null then policy.version end,
      case when denial is not null then now_at end,
      case when denial is null then 'PENDING' else 'REJECTED' end, denial)
    returning * into req;
    if denial is null then
      context_digest := private.attendance_context_digest(schedule, branch, assignment_id);
      insert into private.attendance_challenges(request_id, nonce_digest, policy_version,
        context_digest, issued_at, expires_at)
      values (req.id, p_nonce_digest, policy.version, context_digest, now_at,
        now_at + make_interval(secs => policy.challenge_seconds));
      return private.attendance_response(req);
    end if;
    return private.attendance_response(req);
  end if;

  if denial is null and challenge.context_digest is distinct from
    private.attendance_context_digest(schedule, branch, assignment_id) then
    denial := 'VERIFICATION_CONTEXT_CHANGED';
  end if;

  if denial is null then
    select count(*) into valid_factors
    from private.attendance_verification_results result
    join private.attendance_trusted_verifiers verifier using (verifier_id, factor)
    where result.challenge_id = challenge.id and result.verdict = 'PASS'
      and result.factor in ('GPS', 'FACE_1_TO_1', 'LIVENESS')
      and result.verified_at >= challenge.issued_at and result.verified_at <= now_at
      and now_at < result.valid_until and result.valid_until <= challenge.expires_at
      and case result.factor
        when 'GPS' then
          result.gps_sample_at <= now_at + interval '5 seconds'
          and now_at <= result.gps_sample_at + make_interval(secs => policy.gps_seconds)
          and result.gps_accuracy_m <= 200
          and result.gps_distance_m <= branch.attendance_radius_m
        else
          result.valid_until <= result.verified_at + make_interval(secs => policy.provider_seconds)
          and exists (
            select 1 from private.attendance_provider_transactions provider
            where provider.challenge_id = challenge.id and provider.provider = result.verifier_id
          )
      end;
    if valid_factors <> 3 then denial := 'VERIFICATION_REQUIRED'; end if;
  end if;

  if challenge.id is not null and challenge.consumed_at is null then
    update private.attendance_challenges set consumed_at = now_at where id = challenge.id;
  end if;

  if denial is not null then
    update private.attendance_requests set outcome = 'REJECTED', reason_code = denial,
      decided_at = now_at, decision_policy_version = policy.version
      where id = req.id returning * into req;
    return private.attendance_response(req);
  end if;

  if p_action = 'CHECK_IN' then
    timing := case when now_at < schedule.scheduled_start_at then 'EARLY_IN'
      when now_at > schedule.scheduled_start_at + make_interval(mins => policy.late_in_minutes)
      then 'LATE_IN' else 'ON_TIME' end;
    insert into public.attendance_sessions(schedule_id, employee_id, branch_id, original_assignment_id,
      state, checked_in_at, checkout_deadline_at, policy_version, check_in_timing)
    values (schedule.id, p_actor_uid, schedule.branch_id, assignment_id, 'OPEN', now_at,
      schedule.scheduled_end_at + make_interval(mins => policy.checkout_minutes), policy.version, timing);
  else
    timing := case when now_at < schedule.scheduled_end_at then 'EARLY_OUT'
      when now_at > schedule.scheduled_end_at then 'LATE_OUT' else 'ON_TIME' end;
    update public.attendance_sessions set state = 'COMPLETED', checked_out_at = now_at,
      closed_at = now_at, closure_reason = 'CHECKED_OUT', check_out_timing = timing
      where schedule_id = session.schedule_id and state = 'OPEN';
    if not found then raise exception 'Attendance session changed' using errcode = '40001'; end if;
  end if;

  timing := case when p_action = 'CHECK_IN' then 'CHECKED_IN' else 'CHECKED_OUT' end;
  update private.attendance_requests set outcome = 'ACCEPTED', reason_code = timing,
    decided_at = now_at, decision_policy_version = policy.version, session_schedule_id = schedule.id
    where id = req.id returning * into req;
  insert into private.attendance_session_audit(schedule_id, request_id, event_type, occurred_at, actor_uid)
    values (schedule.id, req.id, timing, now_at, p_actor_uid);
  return private.attendance_response(req);
end;
$$;

revoke all on function private.attendance_submit(uuid, uuid, uuid, text, bytea, bytea)
  from public, anon, authenticated, service_role;
do $$
begin
  if exists (select from pg_roles where rolname = 'authenticator') then
    revoke all on function private.attendance_submit(uuid, uuid, uuid, text, bytea, bytea) from authenticator;
  end if;
end;
$$;

create or replace function biometric_private.attendance_mvp_finish(
  actor uuid, attempt uuid, schedule_id uuid, action text, nonce bytea, enrollment_revision bigint,
  reported_ipv4 text, latitude double precision, longitude double precision, accuracy double precision,
  sample_at timestamptz, mocked boolean
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  req private.attendance_requests%rowtype;
  challenge private.attendance_challenges%rowtype;
  branch public.branches%rowtype;
  decision_at timestamptz;
  distance_m double precision;
  square double precision;
  reason text;
begin
  perform private.attendance_lock_actor(actor);
  select * into req from private.attendance_requests r where r.actor_uid = actor and r.idempotency_key = attempt;
  select * into challenge from private.attendance_challenges c where c.request_id = req.id;
  if challenge.id is null or req.schedule_id is distinct from schedule_id or req.action is distinct from action
    or challenge.nonce_digest is distinct from sha256(nonce) then
    return jsonb_build_object('outcome', 'REJECTED', 'reason_code', 'CHALLENGE_UNAVAILABLE');
  end if;
  if req.outcome <> 'PENDING' then return private.attendance_response(req); end if;

  perform pg_advisory_xact_lock(hashtextextended('face-enrollment:' || actor::text, 0));
  if not exists (select from biometric_private.enrollment_state(actor) e
      where e.status = 'ACTIVE' and e.revision = enrollment_revision) then
    return jsonb_build_object('outcome', 'REJECTED', 'reason_code', 'ENROLLMENT_CHANGED');
  end if;
  select * into branch from public.branches b where b.id = req.branch_id for no key update;
  decision_at := clock_timestamp();
  if challenge.expires_at <= decision_at or challenge.consumed_at is not null then
    return private.attendance_submit(actor, attempt, schedule_id, action, null, nonce);
  end if;

  if mocked is true then reason := 'GPS_MOCKED';
  elsif (latitude between -90 and 90 and longitude between -180 and 180 and accuracy > 0) is distinct from true then
    reason := 'GPS_INVALID_SAMPLE';
  elsif accuracy > 200 then
    reason := 'GPS_ACCURACY_LOW';
  elsif (sample_at <= decision_at + interval '5 seconds' and sample_at >= decision_at - interval '30 seconds') is distinct from true then
    reason := 'GPS_STALE';
  end if;
  if reason is not null then return jsonb_build_object('outcome', 'REJECTED', 'reason_code', reason); end if;

  if branch.latitude is null or branch.longitude is null then
    return jsonb_build_object('outcome', 'REJECTED', 'reason_code', 'GPS_BRANCH_INVALID');
  end if;
  square := power(sin(radians(latitude - branch.latitude) / 2), 2) +
    cos(radians(latitude)) * cos(radians(branch.latitude)) *
    power(sin(radians(longitude - branch.longitude) / 2), 2);
  distance_m := 2 * 6371000 * asin(sqrt(least(1, greatest(0, square))));
  if distance_m > branch.attendance_radius_m then
    return jsonb_build_object('outcome', 'REJECTED', 'reason_code', 'GPS_OUTSIDE_RADIUS');
  end if;

  insert into private.attendance_provider_transactions values (challenge.id, 'mvp-facenet512-fasnet', challenge.id::text);
  insert into private.attendance_verification_results(challenge_id, factor, verifier_id, verdict, verified_at,
    valid_until, gps_sample_at, gps_distance_m, gps_accuracy_m, provider_challenge_id, ipv4_evidence_source)
  values
    (challenge.id, 'GPS', 'mvp-gps', 'PASS', decision_at, least(challenge.expires_at, decision_at + interval '10 seconds'),
      sample_at, distance_m, accuracy, null, null),
    (challenge.id, 'FACE_1_TO_1', 'mvp-facenet512-fasnet', 'PASS', decision_at, least(challenge.expires_at, decision_at + interval '10 seconds'),
      null, null, null, challenge.id, null),
    (challenge.id, 'LIVENESS', 'mvp-facenet512-fasnet', 'PASS', decision_at, least(challenge.expires_at, decision_at + interval '10 seconds'),
      null, null, null, challenge.id, null);
  return private.attendance_submit(actor, attempt, schedule_id, action, null, nonce);
end;
$$;

revoke all on function biometric_private.attendance_mvp_finish(uuid, uuid, uuid, text, bytea, bigint, text, double precision,
    double precision, double precision, timestamptz, boolean) from public, anon, authenticated, service_role;
grant execute on function biometric_private.attendance_mvp_finish(uuid, uuid, uuid, text, bytea, bigint, text, double precision,
    double precision, double precision, timestamptz, boolean) to face_enrollment_executor;

commit;
