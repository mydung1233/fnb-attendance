-- PROPOSED ONLY. Do not run until the owner approves this exact source and
-- independently confirms the SQL connection targets bxsnyhzcewnzkpcvumlo.
-- Send the entire batch together. If a statement errors, explicitly ROLLBACK
-- or close the connection. Never replace the final ROLLBACK with COMMIT.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '20s';
-- Owner approval gate. Uncomment only in the approved review copy.
-- set local phase4a.rollback_probe_approved = 'YES';

do $probe$
declare
  worker uuid := gen_random_uuid();
  branch_id uuid := gen_random_uuid();
  shift_id uuid := gen_random_uuid();
  fixture_schedule_id uuid := gen_random_uuid();
  request_key uuid := gen_random_uuid();
  nonce bytea := sha256(convert_to(gen_random_uuid()::text, 'UTF8'));
  business_day date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
  starts_at timestamptz := clock_timestamp() + interval '5 minutes';
  issued jsonb;
  result jsonb;
begin
  if current_setting('phase4a.rollback_probe_approved', true) is distinct from 'YES' then
    raise exception 'NOT RUN: explicit owner approval required';
  end if;
  if exists (select 1 from private.attendance_trusted_verifiers) then
    raise exception 'NOT RUN: verifier allowlist must be empty';
  end if;

  insert into auth.users(id, email)
    values (worker, 'phase4a-rollback-' || worker::text || '@example.invalid');
  insert into public.employees(user_id, employee_code, employment_type, start_date)
    values (worker, left(worker::text, 24), 'FULL_TIME', business_day);
  insert into public.branches(id, branch_code, name, latitude, longitude,
    wifi_public_ipv4, wifi_verification_enabled)
    values (branch_id, 'P4-RB-' || left(branch_id::text, 8), 'Synthetic rollback fixture',
      10, 106, '8.8.8.8', true);
  insert into public.branch_assignments(user_id, branch_id, assigned_at)
    values (worker, branch_id, business_day);
  insert into public.shifts(id, branch_id, code, name, start_time, end_time)
    values (shift_id, branch_id, 'RB', 'Synthetic rollback shift', '09:00', '17:00');
  insert into public.work_schedules(id, employee_id, branch_id, shift_id, work_date,
    scheduled_start_at, scheduled_end_at, shift_code_snapshot, shift_name_snapshot, break_minutes_snapshot)
    values (fixture_schedule_id, worker, branch_id, shift_id, business_day, starts_at,
      starts_at + interval '1 hour', 'RB', 'Synthetic rollback shift', 0);

  set local role service_role;
  issued := public.attendance_submit(worker, request_key, fixture_schedule_id, 'CHECK_IN', sha256(nonce));
  if issued->>'outcome' is distinct from 'PENDING' or issued->>'challenge_id' is null then
    raise exception 'Expected an eligible pending challenge';
  end if;
  result := public.attendance_submit(worker, request_key, fixture_schedule_id, 'CHECK_IN', null, nonce);
  reset role;

  if result->>'outcome' is distinct from 'REJECTED'
    or result->>'reason_code' is distinct from 'VERIFICATION_REQUIRED' then
    raise exception 'Expected rejection due to missing verification evidence';
  end if;
  if exists (select 1 from public.attendance_sessions s where s.schedule_id = fixture_schedule_id)
    or exists (select 1 from private.attendance_session_audit a where a.schedule_id = fixture_schedule_id) then
    raise exception 'Unexpected attendance session or audit transition';
  end if;
  if not exists (
    select 1 from private.attendance_requests r join private.attendance_challenges c on c.request_id = r.id
    where r.actor_uid = worker and r.idempotency_key = request_key
      and r.outcome = 'REJECTED' and r.reason_code = 'VERIFICATION_REQUIRED'
      and c.consumed_at is not null
      and not exists (select 1 from private.attendance_verification_results v where v.challenge_id = c.id)
  ) then
    raise exception 'Expected terminal denial and consumed challenge without evidence';
  end if;
  raise notice 'Missing-evidence rejection verified inside the transaction; rolling back all fixtures.';
end;
$probe$;

rollback;
