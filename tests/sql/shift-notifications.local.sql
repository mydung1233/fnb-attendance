begin;

do $$
declare
  employee uuid := gen_random_uuid();
  peer uuid := gen_random_uuid();
  session_id uuid := gen_random_uuid();
  branch uuid := gen_random_uuid();
  template uuid := gen_random_uuid();
  target uuid;
  checked uuid;
  cancelled uuid;
  on_leave uuid;
  missed uuid;
  peer_assignment uuid;
  missing_deadline timestamptz := now()-interval '20 seconds';
  original_in timestamptz := now()-interval '9 hours';
  assignment uuid;
  delivery uuid;
  correction uuid;
  scheduled_start timestamptz := now() + interval '29 minutes';
  work_day date := (scheduled_start at time zone 'Asia/Ho_Chi_Minh')::date;
  token_a text := 'ExpoPushToken[fixture-token-a]';
  token_b text := 'ExponentPushToken[fixture-token-b]';
  event_count integer;
begin
  insert into auth.users(id,email) values (employee,'reminders-a@example.test'),(peer,'reminders-b@example.test');
  insert into auth.sessions(id,user_id) values(session_id,employee);
  insert into public.employees(user_id,employee_code,employment_type,start_date) values
    (employee,'REM-A','FULL_TIME',work_day-2),(peer,'REM-B','FULL_TIME',work_day-2);
  insert into public.branches(id,branch_code,name,latitude,longitude) values (branch,'REM','CN Trần Đại Nghĩa',10,106);
  insert into public.branch_assignments(user_id,branch_id,assigned_at) values(employee,branch,work_day-2) returning id into assignment;
  insert into public.branch_assignments(user_id,branch_id,assigned_at) values(peer,branch,work_day-2) returning id into peer_assignment;
  insert into public.shifts(id,branch_id,code,name,start_time,end_time) values(template,branch,'NIGHT','Ca đêm','20:00','03:00');

  perform set_config('request.jwt.claims',jsonb_build_object('sub',employee,'session_id',session_id)::text,true);
  set local role authenticated;
  perform public.shift_push_register(employee,token_a);
  perform public.shift_push_register(employee,token_b);
  insert into public.shift_notification_preferences(user_id,changes) values(employee,false);
  begin
    perform public.shift_push_claim();
    raise exception 'authenticated user can dispatch reminders';
  exception when insufficient_privilege then null;
  end;
  reset role;
  update private.shift_push_devices set registered_at=now()-interval '1 day' where user_id=employee;

  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot) values
    (employee,branch,template,work_day,scheduled_start,scheduled_start+interval '7 hours','NIGHT','Ca đêm',0) returning id into target;
  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot) values
    (employee,branch,template,work_day,now()+interval '4 minutes',now()+interval '24 minutes','NIGHT','Ca sớm',0) returning id into checked;
  insert into public.attendance_sessions(schedule_id,employee_id,branch_id,original_assignment_id,state,checked_in_at,
    checkout_deadline_at,policy_version,check_in_timing)
    values (checked,employee,branch,assignment,'OPEN',now(),now()+interval '2 hours',1,'ON_TIME');
  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot,status,cancelled_at,cancelled_by,cancel_reason)
    values (peer,branch,template,work_day,scheduled_start,scheduled_start+interval '7 hours',
      'NIGHT','Ca đã hủy',0,'CANCELLED',now(),employee,'Hủy ca thử') returning id into cancelled;
  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot) values
    (peer,branch,template,work_day,scheduled_start,scheduled_start+interval '7 hours','NIGHT','Ca nghỉ phép',0) returning id into on_leave;
  insert into public.employee_requests(schedule_id,employee_id,branch_id,kind,status,reason,decided_by,decided_at)
    values(on_leave,peer,branch,'LEAVE','APPROVED','Nghỉ đã duyệt',employee,now());
  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot) values
    (peer,branch,template,(original_in at time zone 'Asia/Ho_Chi_Minh')::date,original_in,
      missing_deadline-interval '120 minutes','NIGHT','Ca thiếu giờ ra',0) returning id into missed;
  insert into public.attendance_sessions(schedule_id,employee_id,branch_id,original_assignment_id,state,checked_in_at,
    checkout_deadline_at,policy_version,check_in_timing)
    values (missed,peer,branch,peer_assignment,'OPEN',original_in,missing_deadline,1,'ON_TIME');
  if private.attendance_close_overdue_locked(peer,missing_deadline) <> 0 then
    raise exception 'checkout closed at the inclusive deadline';
  end if;

  set local role service_role;
  select count(*) into event_count from public.shift_push_claim() c where c.payload->>'scheduleId'=target::text;
  if event_count <> 2 then raise exception 'expected one delivery per device'; end if;
  if exists (select from public.shift_push_claim()) then raise exception 'delivery claimed more than once'; end if;
  reset role;
  if (select count(*) from public.shift_notification_events where user_id=employee) <> 1
    then raise exception 'duplicate center event or successful check-in was ignored'; end if;
  if exists (select from public.shift_notification_events where schedule_id in (cancelled,on_leave))
    then raise exception 'cancelled or leave shift generated an event'; end if;
  if (select count(*) from public.shift_notification_events where schedule_id=missed and payload->>'type'='CHECKOUT_MISSING') <> 1
    or not exists (select from public.attendance_sessions where schedule_id=missed
      and state='MISSING_CHECKOUT' and checked_in_at=original_in and checked_out_at is null)
    then raise exception 'overdue dispatch duplicated the event or altered biometric times'; end if;
  update public.profiles set role='ADMIN' where id=employee;
  perform set_config('request.jwt.claim.sub',peer::text,true);
  set local role authenticated;
  correction := public.employee_supplemental_request_create('MISSING_OUT',
    (original_in at time zone 'Asia/Ho_Chi_Minh')::date,missed,branch,'Giờ ra bổ sung',null,
    missing_deadline-interval '120 minutes',null);
  perform set_config('request.jwt.claim.sub',employee::text,true);
  perform public.employee_request_decide(correction,true,'Duyệt giờ ra');
  perform set_config('request.jwt.claim.sub','',true);
  reset role;
  if exists (select from private.checkout_reminder_candidates where schedule_id=missed)
    then raise exception 'approved checkout correction did not suppress reminders'; end if;
  if not exists (select from public.attendance_sessions where schedule_id=missed
    and state='MISSING_CHECKOUT' and checked_in_at=original_in and checked_out_at is null)
    then raise exception 'supplemental approval altered biometric times'; end if;
  select id into delivery from private.shift_push_deliveries where token=token_a;
  perform public.shift_push_result(delivery,'ticket','receipt-fixture');
  update private.shift_push_deliveries set next_at=now()-interval '1 second' where id=delivery;
  if not exists (select from public.shift_push_receipts() r where r.id=delivery)
    or exists (select from public.shift_push_receipts() r where r.id=delivery)
    then raise exception 'receipt was not claimed exactly once'; end if;
  perform public.shift_push_result(delivery,'invalid');
  if exists (select from private.shift_push_devices where token=token_a and active)
    then raise exception 'invalid push device was not disabled'; end if;

  set local role authenticated;
  perform public.shift_push_revoke(token_b);
  if not exists (select from public.shift_notification_events where schedule_id=target
    and payload->>'body' like '%CN Trần Đại Nghĩa%') then raise exception 'owner could not read notification'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',peer,'session_id',session_id)::text,true);
  if exists (select from public.shift_notification_events where schedule_id=target)
    then raise exception 'notification leaked across users'; end if;
  begin
    perform public.shift_push_register(peer,'ExpoPushToken[fixture-token-c]');
    raise exception 'registered a device with another user session';
  exception when insufficient_privilege then null;
  end;
  reset role;
  if exists (select from private.shift_push_devices where token=token_b and active)
    then raise exception 'logout did not revoke device'; end if;
end;
$$;

rollback;
