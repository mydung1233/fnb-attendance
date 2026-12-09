begin;

do $$
declare
  admin_id uuid := gen_random_uuid();
  manager_id uuid := gen_random_uuid();
  employee uuid := gen_random_uuid();
  other_employee uuid := gen_random_uuid();
  branch uuid := gen_random_uuid();
  other_branch uuid := gen_random_uuid();
  shift_id uuid := gen_random_uuid();
  assignment uuid;
  schedule uuid;
  second_schedule uuid;
  manager_schedule uuid;
  day date := (now() at time zone 'Asia/Ho_Chi_Minh')::date-3;
  start_at timestamptz := (day + time '22:00') at time zone 'Asia/Ho_Chi_Minh';
  end_at timestamptz := start_at+interval '6 hours';
  missing_out uuid := gen_random_uuid();
  missing_in uuid := gen_random_uuid();
  replacement uuid := gen_random_uuid();
  overtime uuid := gen_random_uuid();
  unscheduled uuid := gen_random_uuid();
  manager_correction uuid := gen_random_uuid();
  late_extension uuid := gen_random_uuid();
  shortened uuid := gen_random_uuid();
  conflicting_work uuid := gen_random_uuid();
  unassigned_overtime uuid := gen_random_uuid();
  registered_session uuid := gen_random_uuid();
  delivery_count integer;
  snapshot jsonb;
  attachment text := manager_id::text || '/test-attachment';
begin
  insert into auth.users(id,email) values (admin_id,'audit-admin@example.test'),(manager_id,'audit-manager@example.test'),
    (employee,'audit-employee@example.test'),(other_employee,'audit-other@example.test');
  insert into auth.sessions(id,user_id) values (registered_session,employee);
  insert into private.shift_push_devices(token,user_id,session_id,registered_at)
    values ('ExpoPushToken[correction-fixture]',employee,registered_session,now()-interval '1 hour');
  update public.profiles set role='ADMIN' where id=admin_id;
  update public.profiles set role='MANAGER' where id=manager_id;
  insert into public.employees(user_id,employee_code,employment_type,start_date) values
    (manager_id,'AUD-M','FULL_TIME',day-2),(employee,'AUD-E','FULL_TIME',day-2),(other_employee,'AUD-O','FULL_TIME',day-2);
  insert into public.branches(id,branch_code,name,latitude,longitude) values
    (branch,'AUD','Audit branch',10,106),(other_branch,'AUD2','Other branch',10,106);
  insert into public.branch_assignments(user_id,branch_id,assigned_at) values (employee,branch,day-2) returning id into assignment;
  insert into public.branch_assignments(user_id,branch_id,assigned_at) values (manager_id,branch,day-2),(other_employee,other_branch,day-2);
  insert into public.shifts(id,branch_id,code,name,start_time,end_time) values (shift_id,branch,'AUD','Night',time '22:00',time '04:00');
  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
    values (employee,branch,shift_id,day,start_at,end_at,'AUD','Night',30) returning id into schedule;
  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
    values (employee,branch,shift_id,day+1,start_at+interval '1 day',end_at+interval '1 day','AUD','Night',30) returning id into second_schedule;
  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
    values (manager_id,branch,shift_id,day,start_at,end_at,'AUD','Night',30) returning id into manager_schedule;
  insert into public.attendance_sessions(schedule_id,employee_id,branch_id,original_assignment_id,state,checked_in_at,
    checkout_deadline_at,policy_version,check_in_timing)
    values (schedule,employee,branch,assignment,'OPEN',start_at,end_at+interval '2 hours',1,'ON_TIME');
  select to_jsonb(a) into snapshot from public.attendance_sessions a where schedule_id=schedule;
  insert into storage.objects(bucket_id,name) values ('request-attachments',attachment);

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',employee::text,true);
  if exists (select from public.attendance_correction_branch_assignments(day,day,null)) then
    raise exception 'Employee could read the administrative historical roster';
  end if;
  begin
    perform public.attendance_correction_apply(missing_out,other_employee,other_branch,day,null,'UNASSIGNED',start_at,end_at,'No permission',null,null);
    raise exception 'Employee mutation was permitted';
  exception when insufficient_privilege then null; end;
  perform public.employee_supplemental_request_create('MISSING_OUT',day,schedule,branch,'Pending checkout',null,end_at,null);
  perform set_config('request.jwt.claim.sub',manager_id::text,true);
  if not exists (select from public.attendance_correction_branch_assignments(day,day,null) r where r.user_id=employee)
    or exists (select from public.attendance_correction_branch_assignments(day,day,null) r where r.user_id in (manager_id,other_employee)) then
    raise exception 'Historical roster permissions incorrect';
  end if;
  begin
    perform public.attendance_correction_apply(missing_out,manager_id,branch,day,manager_schedule,'MISSING_BOTH',start_at,end_at,'Own attendance',null,null);
    raise exception 'Manager self-correction was permitted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.attendance_correction_apply(missing_out,other_employee,other_branch,day,null,'UNASSIGNED',start_at,end_at,'Wrong branch',null,null);
    raise exception 'Cross-branch correction was permitted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.attendance_correction_apply(missing_out,employee,branch,day,schedule,'MISSING_OUT',null,end_at,'Conflict',null,null);
    raise exception 'Pending request conflict was missed';
  exception when invalid_parameter_value then
    if sqlerrm not like '%đang chờ xử lý%' then raise; end if;
  end;
  perform public.employee_request_decide((select id from public.employee_requests where schedule_id=schedule),false,'Resolve first');
  perform public.attendance_correction_apply(missing_out,employee,branch,day,schedule,'MISSING_OUT',null,end_at,'Forgot checkout',attachment,null);
  perform public.attendance_correction_apply(missing_out,employee,branch,day,schedule,'MISSING_OUT',null,end_at,'Forgot checkout',attachment,null);
  if not exists (select from public.attendance_corrections where id=missing_out and previous_minutes=0 and approved_minutes=330
    and original_in=start_at and original_out is null and actor_role='MANAGER' and actor_id=manager_id and session_id=schedule) then
    raise exception 'Missing checkout audit or overnight credit incorrect';
  end if;
  begin
    perform public.attendance_correction_revoke(missing_out,'No permission');
    raise exception 'Manager revocation was permitted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.attendance_correction_apply(replacement,employee,branch,day,schedule,'CORRECTION',start_at+interval '10 minutes',end_at,'Stale',null,null);
    raise exception 'Concurrent stale write was permitted';
  exception when serialization_failure then null; end;

  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  begin
    perform public.attendance_correction_apply(missing_in,employee,branch,day+1,second_schedule,'MISSING_IN',
      start_at+interval '1 day 10 minutes',null,'Forgot check-in',null,null);
    raise exception 'Missing check-in silently used the scheduled end';
  exception when invalid_parameter_value then
    if sqlerrm not like '%giờ kết thúc làm việc thực tế%' then raise; end if;
  end;
  perform public.attendance_correction_apply(missing_in,employee,branch,day+1,second_schedule,'MISSING_IN',
    start_at+interval '1 day 10 minutes',end_at+interval '1 day' - interval '15 minutes','Forgot check-in',null,null);
  perform public.attendance_correction_apply(manager_correction,manager_id,branch,day,manager_schedule,'MISSING_BOTH',start_at,end_at,'Both missing',null,null);
  perform public.attendance_correction_apply(overtime,employee,branch,day,schedule,'OVERTIME',end_at,end_at+interval '1 hour','Requested overtime',null,missing_out);
  perform public.attendance_correction_apply(replacement,employee,branch,day,schedule,'CORRECTION',start_at,end_at-interval '30 minutes','Verified shorter period',null,overtime);
  if not exists (select from public.attendance_corrections where id=replacement and previous_minutes=390 and approved_minutes=360)
     or not exists (select from public.attendance_corrections where id=missing_in and approved_minutes=305 and original_out is null)
     or not exists (select from public.attendance_corrections where id=missing_out and status='SUPERSEDED') then
    raise exception 'Expected credited history was not recorded';
  end if;
  begin
    perform public.attendance_correction_revoke(missing_out,'Dependent correction');
    raise exception 'Superseded correction was revoked';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.attendance_correction_apply(gen_random_uuid(),employee,branch,day+1,null,'UNASSIGNED',end_at,end_at+interval '1 hour','Overlap',null,null);
    raise exception 'Double credit was permitted';
  exception when exclusion_violation then null; end;
  perform public.attendance_correction_apply(unscheduled,employee,branch,day+1,null,'UNASSIGNED',end_at+interval '2 hours',
    end_at+interval '3 hours','Unexpected work',null,null);
  perform public.attendance_correction_revoke(overtime,'Overtime cancelled');
  perform public.attendance_correction_revoke(replacement,'Restore prior applicable period');
  if not exists (select from public.attendance_corrections where id=replacement and status='REVOKED' and revoked_by=admin_id
    and revoked_previous_minutes=300 and revoked_result_minutes=330)
    or not exists (select from public.attendance_corrections where id=missing_out and status='EFFECTIVE')
    or (select to_jsonb(a) from public.attendance_sessions a where schedule_id=schedule) is distinct from snapshot then
    raise exception 'Recalculation or original biometric preservation failed';
  end if;
  begin
    perform public.attendance_correction_revoke(replacement,'Duplicate revocation');
    raise exception 'Repeated revocation was accepted';
  exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claim.sub',other_employee::text,true);
  if exists (select from public.attendance_corrections where employee_id=employee)
    or exists (select from storage.objects where name=attachment) then raise exception 'History or attachment escaped RLS'; end if;
  perform set_config('request.jwt.claim.sub',employee::text,true);
  if not exists (select from public.attendance_corrections where id=unscheduled and approved_minutes=60)
    or not exists (select from storage.objects where name=attachment)
    or (select count(*) from public.shift_notification_events where user_id=employee and payload->>'type'='ATTENDANCE_CORRECTION')<>7
    or not exists (select from public.shift_notification_events where id=replacement::text||':revoked'
      and payload->>'correctionId'=replacement::text) then
    raise exception 'Employee audit access or deduplicated notifications missing';
  end if;
  set local role service_role;
  select count(*) into delivery_count from public.shift_push_claim() c
    where c.payload->>'type'='ATTENDANCE_CORRECTION' and c.token='ExpoPushToken[correction-fixture]'
      and c.payload->>'scheduleId'=c.payload->>'correctionId';
  if delivery_count<>7 or exists (select from public.shift_push_claim() where payload->>'type'='ATTENDANCE_CORRECTION') then
    raise exception 'Correction dispatch queue did not claim each eligible event exactly once';
  end if;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform public.attendance_correction_apply(late_extension,employee,branch,day,schedule,'CORRECTION',start_at,
    end_at+interval '90 minutes','Late work',null,replacement);
  perform public.attendance_correction_apply(shortened,employee,branch,day,schedule,'CORRECTION',start_at,
    end_at,'Shorter period',null,late_extension);
  perform public.attendance_correction_apply(conflicting_work,employee,branch,day+1,null,'UNASSIGNED',
    end_at+interval '30 minutes',end_at+interval '90 minutes','Separate work',null,null);
  begin
    perform public.attendance_correction_revoke(shortened,'Would restore overlapping hours');
    raise exception 'Revocation restored hours that overlap another approved period';
  exception when exclusion_violation then null; end;
  if not exists (select from public.attendance_corrections where id=shortened and status='EFFECTIVE') then
    raise exception 'Rejected revocation partially changed the audit chain';
  end if;
  perform public.attendance_correction_apply(unassigned_overtime,employee,branch,day+1,null,'OVERTIME',
    end_at+interval '4 hours',end_at+interval '5 hours','Unexpected overtime',null,null);
  if not exists (select from public.attendance_corrections where id=unassigned_overtime and schedule_id is null
    and correction_type='OVERTIME' and approved_minutes=60) then
    raise exception 'Unassigned overtime did not credit its actual period';
  end if;
end;
$$;

rollback;
