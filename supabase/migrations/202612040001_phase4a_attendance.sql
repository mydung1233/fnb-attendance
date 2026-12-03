begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

alter table public.work_schedules
  add constraint attendance_schedule_identity unique (id, employee_id, branch_id);
alter table public.branch_assignments
  add constraint attendance_assignment_identity unique (id, user_id, branch_id);

create table private.attendance_policy_versions (
  version integer primary key,
  effective_at timestamptz not null unique check (isfinite(effective_at)),
  business_timezone text not null check (business_timezone = 'Asia/Ho_Chi_Minh'),
  early_in_minutes integer not null check (early_in_minutes >= 0),
  late_in_minutes integer not null check (late_in_minutes >= 0),
  last_in_minutes integer not null check (last_in_minutes >= late_in_minutes),
  checkout_minutes integer not null check (checkout_minutes >= 0),
  challenge_seconds integer not null check (challenge_seconds between 1 and 180),
  gps_seconds integer not null check (gps_seconds between 1 and 30),
  gps_accuracy_m integer not null check (gps_accuracy_m between 1 and 30),
  provider_seconds integer not null check (provider_seconds between 1 and 60),
  idempotency_days integer not null check (idempotency_days >= 7)
);

insert into private.attendance_policy_versions values
  (1, clock_timestamp(), 'Asia/Ho_Chi_Minh', 15, 5, 60, 120, 180, 30, 30, 60, 7);

create table public.attendance_sessions (
  schedule_id uuid primary key,
  employee_id uuid not null,
  branch_id uuid not null,
  original_assignment_id uuid not null,
  state text not null,
  checked_in_at timestamptz not null check (isfinite(checked_in_at)),
  checked_out_at timestamptz check (isfinite(checked_out_at)),
  checkout_deadline_at timestamptz not null check (isfinite(checkout_deadline_at)),
  closed_at timestamptz check (isfinite(closed_at)),
  policy_version integer not null references private.attendance_policy_versions(version) on delete restrict,
  check_in_timing text not null check (check_in_timing in ('EARLY_IN', 'ON_TIME', 'LATE_IN')),
  check_out_timing text check (check_out_timing in ('EARLY_OUT', 'ON_TIME', 'LATE_OUT')),
  closure_reason text,
  foreign key (schedule_id, employee_id, branch_id)
    references public.work_schedules(id, employee_id, branch_id) on delete restrict,
  foreign key (original_assignment_id, employee_id, branch_id)
    references public.branch_assignments(id, user_id, branch_id) on delete restrict,
  check (checkout_deadline_at > checked_in_at),
  check (checked_out_at > checked_in_at and checked_out_at <= checkout_deadline_at),
  check (
    (state = 'OPEN' and checked_out_at is null and closed_at is null
      and closure_reason is null and check_out_timing is null)
    or (state = 'COMPLETED' and checked_out_at is not null and closed_at is not null
      and closed_at = checked_out_at and closure_reason is not null
      and closure_reason = 'CHECKED_OUT' and check_out_timing is not null)
    or (state = 'MISSING_CHECKOUT' and checked_out_at is null and closed_at is not null
      and closed_at > checkout_deadline_at and closure_reason is not null
      and closure_reason = 'DEADLINE_EXPIRED' and check_out_timing is null)
  )
);

create unique index attendance_one_open on public.attendance_sessions(employee_id) where state = 'OPEN';
create index attendance_employee_time on public.attendance_sessions(employee_id, checked_in_at desc);
create index attendance_branch_time on public.attendance_sessions(branch_id, checked_in_at desc);
create index attendance_overdue on public.attendance_sessions(checkout_deadline_at) where state = 'OPEN';
create index attendance_assignment_fk on public.attendance_sessions(original_assignment_id);

create table private.attendance_requests (
  id uuid primary key default gen_random_uuid(),
  actor_uid uuid not null,
  idempotency_key uuid not null,
  intent_digest bytea not null check (octet_length(intent_digest) = 32),
  action text not null check (action in ('CHECK_IN', 'CHECK_OUT')),
  schedule_id uuid references public.work_schedules(id) on delete restrict,
  branch_id uuid references public.branches(id) on delete restrict,
  session_schedule_id uuid references public.attendance_sessions(schedule_id) on delete restrict,
  received_at timestamptz not null check (isfinite(received_at)),
  decided_at timestamptz check (isfinite(decided_at) and decided_at >= received_at),
  issuance_policy_version integer references private.attendance_policy_versions(version) on delete restrict,
  decision_policy_version integer references private.attendance_policy_versions(version) on delete restrict,
  outcome text not null default 'PENDING' check (outcome in ('PENDING', 'ACCEPTED', 'REJECTED')),
  reason_code text,
  unique (actor_uid, idempotency_key),
  unique (id, issuance_policy_version),
  check ((outcome = 'PENDING') = (decision_policy_version is null)),
  check (outcome = 'REJECTED' or issuance_policy_version is not null),
  check (outcome <> 'ACCEPTED' or issuance_policy_version = decision_policy_version),
  check ((schedule_id is null) = (branch_id is null)),
  check ((outcome = 'PENDING') = (decided_at is null)),
  check ((outcome = 'PENDING') = (reason_code is null)),
  check ((outcome = 'ACCEPTED') = (session_schedule_id is not null))
);

create index attendance_request_actor_time on private.attendance_requests(actor_uid, received_at desc);
create index attendance_request_branch_time on private.attendance_requests(branch_id, received_at desc);
create index attendance_request_schedule_fk on private.attendance_requests(schedule_id);
create index attendance_request_session_fk on private.attendance_requests(session_schedule_id);

create table private.attendance_challenges (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  nonce_digest bytea not null unique check (octet_length(nonce_digest) = 32),
  policy_version integer not null references private.attendance_policy_versions(version) on delete restrict,
  context_digest bytea not null check (octet_length(context_digest) = 32),
  issued_at timestamptz not null check (isfinite(issued_at)),
  expires_at timestamptz not null check (isfinite(expires_at) and expires_at > issued_at
    and expires_at <= issued_at + interval '180 seconds'),
  consumed_at timestamptz check (isfinite(consumed_at) and consumed_at >= issued_at),
  foreign key (request_id, policy_version)
    references private.attendance_requests(id, issuance_policy_version) on delete restrict
);

create index attendance_challenge_pending_expiry on private.attendance_challenges(expires_at)
  where consumed_at is null;

-- Future verifier migrations must explicitly approve identities and grant their
-- specific evidence writer. Phase 4A seeds no verifier and grants no writer.
create table private.attendance_trusted_verifiers (
  verifier_id text not null,
  factor text not null check (factor in ('GPS', 'PUBLIC_IPV4', 'FACE_1_TO_1', 'LIVENESS')),
  primary key (verifier_id, factor)
);

create table private.attendance_provider_transactions (
  challenge_id uuid primary key references private.attendance_challenges(id) on delete restrict,
  provider text not null,
  transaction_ref text not null,
  unique (provider, transaction_ref)
);

create table private.attendance_verification_results (
  challenge_id uuid not null references private.attendance_challenges(id) on delete restrict,
  factor text not null,
  verifier_id text not null,
  verdict text not null check (verdict in ('PASS', 'FAIL', 'UNAVAILABLE')),
  verified_at timestamptz not null check (isfinite(verified_at)),
  valid_until timestamptz not null check (isfinite(valid_until) and valid_until > verified_at),
  gps_sample_at timestamptz check (isfinite(gps_sample_at)),
  gps_distance_m numeric check (gps_distance_m >= 0 and gps_distance_m < 21000000),
  gps_accuracy_m numeric check (gps_accuracy_m > 0 and gps_accuracy_m < 100000),
  provider_challenge_id uuid references private.attendance_provider_transactions(challenge_id) on delete restrict,
  primary key (challenge_id, factor),
  foreign key (verifier_id, factor) references private.attendance_trusted_verifiers on delete restrict,
  check (
    (factor = 'GPS' and verdict = 'PASS' and gps_sample_at is not null
      and gps_distance_m is not null and gps_accuracy_m is not null)
    or (gps_sample_at is null and gps_distance_m is null and gps_accuracy_m is null
      and (factor <> 'GPS' or verdict <> 'PASS'))
  ),
  check (
    (factor in ('FACE_1_TO_1', 'LIVENESS') and
      (provider_challenge_id is not null or verdict <> 'PASS')
      and (provider_challenge_id is null or provider_challenge_id = challenge_id))
    or (factor in ('GPS', 'PUBLIC_IPV4') and provider_challenge_id is null)
  )
);

create table private.attendance_session_audit (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.attendance_sessions(schedule_id) on delete restrict,
  request_id uuid references private.attendance_requests(id) on delete restrict,
  event_type text not null check (event_type in ('CHECKED_IN', 'CHECKED_OUT', 'MISSING_CHECKOUT')),
  occurred_at timestamptz not null check (isfinite(occurred_at)),
  actor_uid uuid,
  unique (schedule_id, event_type),
  check ((event_type = 'MISSING_CHECKOUT' and request_id is null and actor_uid is null)
    or (event_type <> 'MISSING_CHECKOUT' and request_id is not null and actor_uid is not null))
);

create index attendance_session_audit_request_fk on private.attendance_session_audit(request_id);

alter table public.attendance_sessions enable row level security;
alter table private.attendance_requests enable row level security;
alter table private.attendance_challenges enable row level security;
alter table private.attendance_verification_results enable row level security;
alter table private.attendance_session_audit enable row level security;
alter table private.attendance_policy_versions enable row level security;
alter table private.attendance_provider_transactions enable row level security;
alter table private.attendance_trusted_verifiers enable row level security;

revoke all on public.attendance_sessions, private.attendance_requests,
  private.attendance_challenges, private.attendance_verification_results,
  private.attendance_session_audit, private.attendance_policy_versions,
  private.attendance_provider_transactions, private.attendance_trusted_verifiers
  from public, anon, authenticated, service_role;
grant select on public.attendance_sessions to authenticated;

create policy attendance_session_read on public.attendance_sessions for select to authenticated
  using (public.phase3_can_manage_branch(branch_id)
    or (employee_id = auth.uid() and public.has_role('EMPLOYEE')));

create function private.attendance_preserve_history()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if tg_table_name = 'attendance_sessions' and tg_op = 'UPDATE' then
    if old.state = 'OPEN' and new.state in ('COMPLETED', 'MISSING_CHECKOUT')
       and (new.schedule_id, new.employee_id, new.branch_id, new.original_assignment_id,
         new.checked_in_at, new.checkout_deadline_at, new.policy_version, new.check_in_timing)
       is not distinct from
         (old.schedule_id, old.employee_id, old.branch_id, old.original_assignment_id,
         old.checked_in_at, old.checkout_deadline_at, old.policy_version, old.check_in_timing) then
      return new;
    end if;
  elsif tg_table_name = 'attendance_requests' and tg_op = 'UPDATE' then
    if old.outcome = 'PENDING' and new.outcome <> 'PENDING'
       and (new.id, new.actor_uid, new.idempotency_key, new.intent_digest, new.action,
         new.schedule_id, new.branch_id, new.received_at, new.issuance_policy_version)
       is not distinct from (old.id, old.actor_uid, old.idempotency_key, old.intent_digest,
         old.action, old.schedule_id, old.branch_id, old.received_at, old.issuance_policy_version) then
      return new;
    end if;
  end if;
  raise exception 'Attendance history is immutable' using errcode = '23514';
end;
$$;

create trigger attendance_session_history before update or delete on public.attendance_sessions
  for each row execute function private.attendance_preserve_history();
create trigger attendance_request_history before update or delete on private.attendance_requests
  for each row execute function private.attendance_preserve_history();
create trigger attendance_audit_history before update or delete on private.attendance_session_audit
  for each row execute function private.attendance_preserve_history();
create trigger attendance_policy_history before update or delete on private.attendance_policy_versions
  for each row execute function private.attendance_preserve_history();

create function private.attendance_lock_actor(p_actor uuid)
returns void language plpgsql set search_path = pg_catalog as $$
begin
  perform 1 from public.profiles where id = p_actor for share;
  perform pg_advisory_xact_lock(hashtextextended(p_actor::text, 0));
  perform 1 from public.employees where user_id = p_actor for share;
end;
$$;

create function private.attendance_context_digest(
  p_schedule public.work_schedules, p_branch public.branches, p_assignment uuid
)
returns bytea language sql set search_path = pg_catalog
set timezone = 'UTC' as $$
  select sha256(convert_to(jsonb_build_array(p_schedule.id, p_schedule.employee_id,
    p_schedule.branch_id, p_schedule.shift_id, p_schedule.work_date, p_schedule.status,
    p_schedule.scheduled_start_at, p_schedule.scheduled_end_at,
    p_schedule.shift_code_snapshot, p_schedule.shift_name_snapshot, p_schedule.break_minutes_snapshot,
    p_schedule.updated_at,
    p_branch.latitude, p_branch.longitude, p_branch.attendance_radius_m,
    p_branch.wifi_verification_enabled, p_branch.wifi_public_ipv4, p_assignment)::text, 'UTF8'));
$$;

create function private.attendance_close_overdue_locked(p_actor uuid, p_now timestamptz)
returns integer language sql set search_path = pg_catalog as $$
  with closed as (
    update public.attendance_sessions
    set state = 'MISSING_CHECKOUT', closed_at = p_now, closure_reason = 'DEADLINE_EXPIRED'
    where employee_id = p_actor and state = 'OPEN' and checkout_deadline_at < p_now
    returning schedule_id
  ), audit as (
    insert into private.attendance_session_audit(schedule_id, event_type, occurred_at)
    select schedule_id, 'MISSING_CHECKOUT', p_now from closed
    returning 1
  )
  select count(*)::integer from audit;
$$;

create function public.attendance_close_overdue(p_employee_id uuid)
returns integer language plpgsql security definer set search_path = pg_catalog as $$
begin
  if p_employee_id is null then raise exception 'Employee required' using errcode = '22023'; end if;
  perform private.attendance_lock_actor(p_employee_id);
  return private.attendance_close_overdue_locked(p_employee_id, clock_timestamp());
end;
$$;

create function private.attendance_response(p_request private.attendance_requests)
returns jsonb language sql set search_path = pg_catalog as $$
  select jsonb_build_object('outcome', p_request.outcome, 'reason_code', p_request.reason_code,
    'schedule_id', p_request.schedule_id, 'decided_at', p_request.decided_at,
    'session_schedule_id', p_request.session_schedule_id)
    || case when p_request.outcome = 'PENDING' then coalesce((
      select jsonb_build_object('challenge_id', challenge.id, 'expires_at', challenge.expires_at)
      from private.attendance_challenges challenge where challenge.request_id = p_request.id
    ), '{}'::jsonb) else '{}'::jsonb end;
$$;

-- Edge derives the nonce with a server-only HMAC of canonical actor/key/intent.
-- It can rederive it for a retry. Issuance receives the digest, finalization receives the nonce.
-- A null digest means finalize the existing intent, never create another request.
create function public.attendance_submit(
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

  if denial is null and (not branch.wifi_verification_enabled or branch.wifi_public_ipv4 is null) then
    denial := 'MANDATORY_IP_UNCONFIGURED';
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
      and result.verified_at >= challenge.issued_at and result.verified_at <= now_at
      and now_at < result.valid_until and result.valid_until <= challenge.expires_at
      and case result.factor
        when 'GPS' then
          result.gps_sample_at >= challenge.issued_at and result.gps_sample_at <= result.verified_at
          and now_at <= result.gps_sample_at + make_interval(secs => policy.gps_seconds)
          and result.gps_accuracy_m <= policy.gps_accuracy_m
          and result.gps_distance_m + result.gps_accuracy_m <= branch.attendance_radius_m
        -- Phase 4A has no IP writer. A reviewed 4B writer/finalizer must bind the
        -- observation to the same finalization invocation before approving this factor.
        when 'PUBLIC_IPV4' then
          result.valid_until <= result.verified_at + make_interval(secs => policy.challenge_seconds)
        else
          result.valid_until <= result.verified_at + make_interval(secs => policy.provider_seconds)
          and exists (
            select 1 from private.attendance_provider_transactions provider
            where provider.challenge_id = challenge.id and provider.provider = result.verifier_id
          )
      end;
    if valid_factors <> 4 then denial := 'VERIFICATION_REQUIRED'; end if;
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

create function public.attendance_read_requests(p_before timestamptz default null, p_limit integer default 50)
returns table (schedule_id uuid, branch_id uuid, action text, received_at timestamptz,
  decided_at timestamptz, outcome text, reason_code text)
language sql stable security definer set search_path = pg_catalog as $$
  select r.schedule_id, r.branch_id, r.action, r.received_at, r.decided_at, r.outcome, r.reason_code
  from private.attendance_requests r
  where auth.uid() is not null and r.outcome <> 'PENDING'
    and (r.actor_uid = auth.uid() and (public.has_role('EMPLOYEE') or public.has_role('MANAGER'))
      or public.phase3_is_admin()
      or (r.branch_id is not null and public.phase3_can_manage_branch(r.branch_id)))
    and (p_before is null or r.received_at < p_before)
  order by r.received_at desc, r.id desc limit greatest(1, least(coalesce(p_limit, 50), 100));
$$;

create function public.attendance_read_session_audit(p_schedule_id uuid)
returns table (schedule_id uuid, event_type text, occurred_at timestamptz)
language sql stable security definer set search_path = pg_catalog as $$
  select audit.schedule_id, audit.event_type, audit.occurred_at
  from private.attendance_session_audit audit
  join public.attendance_sessions session on session.schedule_id = audit.schedule_id
  where auth.uid() is not null and audit.schedule_id = p_schedule_id
    and (public.phase3_can_manage_branch(session.branch_id)
      or (session.employee_id = auth.uid() and public.has_role('EMPLOYEE')))
  order by audit.occurred_at;
$$;

create function private.attendance_protect_schedule()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  if exists (select 1 from public.attendance_sessions where schedule_id = old.id) then
    raise exception 'Schedule already has attendance' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger attendance_protect_schedule before update or delete on public.work_schedules
  for each row execute function private.attendance_protect_schedule();

revoke all on function private.attendance_preserve_history(),
  private.attendance_lock_actor(uuid),
  private.attendance_context_digest(public.work_schedules, public.branches, uuid),
  private.attendance_close_overdue_locked(uuid, timestamptz),
  private.attendance_response(private.attendance_requests),
  private.attendance_protect_schedule(),
  public.attendance_submit(uuid, uuid, uuid, text, bytea, bytea),
  public.attendance_close_overdue(uuid),
  public.attendance_read_requests(timestamptz, integer),
  public.attendance_read_session_audit(uuid) from public, anon, authenticated, service_role;

grant execute on function public.attendance_submit(uuid, uuid, uuid, text, bytea, bytea),
  public.attendance_close_overdue(uuid) to service_role;
grant execute on function public.attendance_read_requests(timestamptz, integer),
  public.attendance_read_session_audit(uuid) to authenticated;

create or replace function public.phase3_work_schedule_update(
  requested_schedule_id uuid,
  requested_employee_id uuid,
  requested_branch_id uuid,
  requested_shift_id uuid,
  requested_work_date date,
  requested_note text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  current_record public.work_schedules%rowtype;
  source_employee uuid;
  source_branch uuid;
  refresh_snapshot boolean;
begin
  select employee_id, branch_id into source_employee, source_branch
    from public.work_schedules where id = requested_schedule_id;
  if not found or not public.phase3_can_manage_branch(source_branch)
      or not public.phase3_can_manage_branch(requested_branch_id) then
    raise exception 'Schedule management permission required' using errcode = '42501';
  end if;
  perform public.phase3_lock_mutation(array[source_employee, requested_employee_id], array[source_branch, requested_branch_id]);
  select * into current_record from public.work_schedules where id = requested_schedule_id for update;
  if not found or not public.phase3_can_manage_branch(current_record.branch_id)
      or not public.phase3_can_manage_branch(requested_branch_id) then
    raise exception 'Schedule management permission required' using errcode = '42501';
  end if;
  if (source_employee, source_branch) is distinct from (current_record.employee_id, current_record.branch_id) then
    raise exception 'Schedule assignment changed concurrently; retry' using errcode = '40001';
  end if;
  if exists (select 1 from public.attendance_sessions where schedule_id = requested_schedule_id) then
    raise exception 'Schedule already has attendance' using errcode = '23514';
  end if;
  if current_record.status <> 'SCHEDULED' or current_record.scheduled_start_at <= clock_timestamp() then
    raise exception 'Only scheduled work before start may be updated' using errcode = '22023';
  end if;
  refresh_snapshot := (current_record.shift_id, current_record.branch_id, current_record.work_date)
    is distinct from (requested_shift_id, requested_branch_id, requested_work_date);
  if refresh_snapshot or current_record.employee_id is distinct from requested_employee_id then
    perform public.phase3_validate_schedule_target(requested_employee_id, requested_branch_id, requested_shift_id, requested_work_date, refresh_snapshot);
  end if;
  if refresh_snapshot then
    select * into current_record.scheduled_start_at, current_record.scheduled_end_at,
      current_record.shift_code_snapshot, current_record.shift_name_snapshot, current_record.break_minutes_snapshot
      from public.phase3_schedule_times(requested_shift_id, requested_branch_id, requested_work_date);
  end if;
  if current_record.scheduled_start_at <= clock_timestamp() then raise exception 'Schedule must start in the future' using errcode = '22023'; end if;
  update public.work_schedules set employee_id = requested_employee_id, branch_id = requested_branch_id,
    shift_id = requested_shift_id, work_date = requested_work_date,
    scheduled_start_at = current_record.scheduled_start_at, scheduled_end_at = current_record.scheduled_end_at,
    shift_code_snapshot = current_record.shift_code_snapshot, shift_name_snapshot = current_record.shift_name_snapshot,
    break_minutes_snapshot = current_record.break_minutes_snapshot, note = nullif(trim(requested_note), '')
    where id = requested_schedule_id;
exception when exclusion_violation then
  raise exception 'Employee already has an overlapping schedule' using errcode = '23P01';
end;
$$;

create or replace function public.phase3_work_schedule_cancel(requested_schedule_id uuid, requested_cancel_reason text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  current_record public.work_schedules%rowtype;
  source_employee uuid;
  source_branch uuid;
  mutation_time timestamptz;
begin
  select employee_id, branch_id into source_employee, source_branch
    from public.work_schedules where id = requested_schedule_id;
  if not found or not public.phase3_can_manage_branch(source_branch) then
    raise exception 'Schedule management permission required' using errcode = '42501';
  end if;
  perform public.phase3_lock_mutation(array[source_employee], array[source_branch]);
  select * into current_record from public.work_schedules where id = requested_schedule_id for update;
  if not found or not public.phase3_can_manage_branch(current_record.branch_id) then
    raise exception 'Schedule management permission required' using errcode = '42501';
  end if;
  if (source_employee, source_branch) is distinct from (current_record.employee_id, current_record.branch_id) then
    raise exception 'Schedule assignment changed concurrently; retry' using errcode = '40001';
  end if;
  mutation_time := clock_timestamp();
  if exists (select 1 from public.attendance_sessions where schedule_id = requested_schedule_id) then
    raise exception 'Schedule already has attendance' using errcode = '23514';
  end if;
  if current_record.status <> 'SCHEDULED' or current_record.scheduled_start_at <= mutation_time then
    raise exception 'Only scheduled work before start may be cancelled' using errcode = '22023';
  end if;
  if length(trim(coalesce(requested_cancel_reason, ''))) not between 1 and 500 then
    raise exception 'Cancel reason must contain 1 to 500 characters' using errcode = '22023';
  end if;
  update public.work_schedules set status = 'CANCELLED', cancelled_at = mutation_time,
    cancelled_by = auth.uid(), cancel_reason = trim(requested_cancel_reason)
    where id = requested_schedule_id;
end;
$$;

commit;

