begin;

do $$
declare
  admin_id uuid:=gen_random_uuid();
  manager_id uuid:=gen_random_uuid();
  worker uuid:=gen_random_uuid();
  branch uuid:=gen_random_uuid();
  other_branch uuid:=gen_random_uuid();
  shift uuid:=gen_random_uuid();
  shift_other uuid:=gen_random_uuid();
  assignment uuid;
  overnight uuid;
  missing uuid;
  other_schedule uuid;
  request_id uuid;
  correction uuid:=gen_random_uuid();
  month_start date:=(date_trunc('month',now() at time zone 'Asia/Ho_Chi_Minh')-interval '2 months')::date;
  work_day date:=(month_start+interval '1 month')::date-1;
  start_at timestamptz;
  end_at timestamptz;
  original jsonb;
  totals jsonb:='{"employees":1,"scheduled":660,"credited":330,"supplemental":0,"overtime":0}';
begin
  start_at:=(work_day+time '22:00') at time zone 'Asia/Ho_Chi_Minh';
  end_at:=start_at+interval '6 hours';
  insert into auth.users(id,email) values(admin_id,'closing-admin@example.test'),(manager_id,'closing-manager@example.test'),(worker,'closing-worker@example.test');
  update public.profiles set role='ADMIN' where id=admin_id;
  update public.profiles set role='MANAGER' where id=manager_id;
  insert into public.employees(user_id,employee_code,employment_type,start_date) values
    (worker,'CL-E','FULL_TIME',month_start),(manager_id,'CL-M','FULL_TIME',month_start);
  insert into public.branches(id,branch_code,name,latitude,longitude) values
    (branch,'CL','Closing test',10,106),(other_branch,'CL-2','Other closing branch',10,106);
  insert into public.branch_assignments(user_id,branch_id,assigned_at) values(worker,branch,month_start) returning id into assignment;
  insert into public.branch_assignments(user_id,branch_id,assigned_at) values(manager_id,branch,month_start);
  insert into public.shifts(id,branch_id,code,name,start_time,end_time) values
    (shift,branch,'CL','Night','22:00','04:00'),(shift_other,other_branch,'CL2','Night','22:00','04:00');
  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
    values(worker,branch,shift,work_day,start_at,end_at,'CL','Night',30) returning id into overnight;
  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
    values(worker,branch,shift,work_day-1,start_at-interval '1 day',end_at-interval '1 day','CL','Night',30) returning id into missing;
  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
    values(worker,other_branch,shift_other,work_day-2,start_at-interval '2 days',end_at-interval '2 days','CL2','Night',30) returning id into other_schedule;
  insert into public.attendance_sessions(schedule_id,employee_id,branch_id,original_assignment_id,state,checked_in_at,
    checked_out_at,checkout_deadline_at,closed_at,closure_reason,policy_version,check_in_timing,check_out_timing)
    values(overnight,worker,branch,assignment,'COMPLETED',start_at,end_at,end_at+interval '2 hours',end_at,'CHECKED_OUT',1,'ON_TIME','ON_TIME');
  select to_jsonb(a) into original from public.attendance_sessions a where schedule_id=overnight;
  insert into public.employee_requests(employee_id,branch_id,schedule_id,kind,reason,proposed_in,proposed_out)
    values(worker,branch,overnight,'ADJUSTMENT','Fixture pending',start_at,end_at) returning id into request_id;
  if not exists(select from pg_locks where pid=pg_backend_pid() and locktype='advisory'
    and classid=84373 and objid=6 and mode='ShareLock' and granted) then raise exception 'Attendance write did not acquire the closing lock'; end if;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',manager_id::text,true);
  begin
    perform public.timesheet_set_closed(branch,month_start,true,0,null,totals);
    raise exception 'Manager closed period';
  exception when insufficient_privilege then null; end;
  begin
    perform public.timesheet_review(other_branch,month_start);
    raise exception 'Manager reviewed other branch';
  exception when insufficient_privilege then null; end;
  if (select count(*) from public.timesheet_review(branch,month_start) where kind in ('MISSING','PENDING'))<>2 then
    raise exception 'Missing or pending blocker was not reported';
  end if;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  begin
    perform public.timesheet_set_closed(branch,(date_trunc('month',now() at time zone 'Asia/Ho_Chi_Minh'))::date,true,0,null,totals);
    raise exception 'Current period closed too early';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.timesheet_set_closed(branch,month_start,true,0,null,totals);
    raise exception 'Unresolved period was closed';
  exception when invalid_parameter_value then null; end;
  reset role;
  update public.employee_requests set status='REJECTED',decided_at=now(),decided_by=admin_id where id=request_id;
  set local role authenticated;
  perform public.timesheet_confirm_zero(missing,'Không xác nhận được thời gian làm việc');
  perform public.sheet_dispatch(branch,month_start,'SEND');
  perform set_config('request.jwt.claim.sub',worker::text,true);
  perform public.sheet_reply((public.sheet_read(branch,month_start)->'reviews'->0->>'id')::uuid,1);
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  begin
    perform public.timesheet_set_closed(branch,month_start,true,0,null,'{}'::jsonb);
    raise exception 'Stale preview was accepted';
  exception when serialization_failure then null; end;
  if exists(select from public.timesheet_periods where branch_id=branch) then raise exception 'Partial close persisted'; end if;
  if public.timesheet_set_closed(branch,month_start,true,0,'First close',totals)<>1 then raise exception 'Wrong version'; end if;
  if not exists(select from pg_locks where pid=pg_backend_pid() and locktype='advisory'
    and classid=84373 and objid=6 and mode='ExclusiveLock' and granted) then raise exception 'Close did not serialize against attendance writes'; end if;
  if not exists(select from public.timesheet_finalized_rows where row_id=overnight and month=month_start and work_date=work_day
    and credited_minutes=330 and effective_out=end_at) then raise exception 'Overnight credit or attribution incorrect'; end if;
  if not exists(select from public.timesheet_finalized_rows where row_id=missing and credited_minutes=0 and zero_credit_reason is not null) then
    raise exception 'Zero-credit decision not captured';
  end if;
  begin
    perform public.attendance_correction_apply(correction,worker,branch,work_day,overnight,'CORRECTION',start_at,end_at-interval '30 minutes','Update',null,null);
    raise exception 'Locked correction allowed';
  exception when object_not_in_prerequisite_state then null; end;
  perform set_config('request.jwt.claim.sub',worker::text,true);
  if not exists(select from public.timesheet_finalized_rows where row_id=overnight) or exists(select from public.timesheet_closing_history) then
    raise exception 'Employee snapshot or history access incorrect';
  end if;
  begin
    perform public.employee_supplemental_request_create('CORRECTION',work_day,overnight,branch,
      'Revise after closing',start_at,end_at-interval '10 minutes',null);
    raise exception 'Employee submitted request in a closed month';
  exception when object_not_in_prerequisite_state then null; end;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  reset role;
  begin
    update public.work_schedules set break_minutes_snapshot=10 where id=missing;
    raise exception 'Locked schedule changed';
  exception when object_not_in_prerequisite_state then null; end;
  begin
    insert into public.attendance_sessions(schedule_id,employee_id,branch_id,original_assignment_id,state,checked_in_at,
      checkout_deadline_at,policy_version,check_in_timing)
    values(missing,worker,branch,assignment,'OPEN',start_at-interval '1 day',end_at-interval '1 day',1,'ON_TIME');
    raise exception 'Locked attendance session inserted';
  exception when object_not_in_prerequisite_state then null; end;
  begin
    insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
      shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
    values(worker,other_branch,shift_other,work_day+1,end_at-interval '2 hours',end_at+interval '1 hour','CL2','Overlap',0);
    raise exception 'Adjacent unlocked period overlapped the overnight finalized credit';
  exception when object_not_in_prerequisite_state then null; end;
  update public.work_schedules set break_minutes_snapshot=10 where id=other_schedule;
  if not found then raise exception 'Other branch write was blocked'; end if;
  set local role authenticated;
  begin
    perform public.timesheet_set_closed(branch,month_start,false,1,' ',null);
    raise exception 'Empty reason allowed';
  exception when invalid_parameter_value then null; end;
  perform public.timesheet_set_closed(branch,month_start,false,1,'Kiểm tra lại giờ ra',null);
  perform public.pay_rate_add(worker,month_start,25000,null);
  if not (public.payroll_read(branch,month_start)->'rows' @> '[{"regular":330,"total":137500}]')
    then raise exception 'Wrong reopened pay'; end if;
  perform public.attendance_correction_apply(correction,worker,branch,work_day,overnight,'CORRECTION',start_at,
    end_at-interval '30 minutes','Update',null,null);
  if not (public.payroll_read(branch,month_start)->'rows' @> '[{"regular":300,"total":125000}]')
    then raise exception 'Wrong corrected pay'; end if;
  totals:=jsonb_set(totals,'{credited}','300');
  set constraints all immediate;
  perform set_config('request.jwt.claim.sub',worker::text,true);
  perform public.sheet_reply((public.sheet_read(branch,month_start)->'reviews'->0->>'id')::uuid,2);
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  if public.timesheet_set_closed(branch,month_start,true,1,'Second close',totals)<>2 then raise exception 'Wrong reclose version'; end if;
  begin
    perform public.attendance_correction_revoke(correction,'Attempt after close');
    raise exception 'Locked correction revoked';
  exception when object_not_in_prerequisite_state then null; end;
  if (select count(*) from public.timesheet_closing_history where branch_id=branch)<>3
    or not exists(select from public.timesheet_snapshot_rows where row_id=overnight and version=1 and credited_minutes=330)
    or not exists(select from public.timesheet_finalized_rows where row_id=overnight and version=2 and credited_minutes=300)
    or (select to_jsonb(a) from public.attendance_sessions a where schedule_id=overnight) is distinct from original then
    raise exception 'History, current credit or biometric preservation incorrect';
  end if;
end;
$$;

rollback;
