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
  part record;
  sample record;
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
  -- Five-hour window, independent of the live entry gate.
  update public.work_schedules set break_minutes_snapshot=0,scheduled_end_at=end_at-interval '1 hour'
    where id=overnight;
  for sample in select * from (values
    (-60,300,300),(-60,360,300),(-60,240,240),(-30,300,300),(0,300,300),
    (0,360,300),(30,300,270),(30,360,270),(30,270,240),(60,240,180),
    (120,60,0),(301,360,0),(null,300,0),(0,null,0),(null,null,0)
  ) as examples(i,o,expected) loop
    select * into strict part from public.attendance_credit_parts(overnight,
      start_at+make_interval(mins=>sample.i),start_at+make_interval(mins=>sample.o),false);
    if part.inside is distinct from sample.expected or part.outside<>0 or part.overtime<>0 then
      raise exception 'Wrong credit for %',sample;
    end if;
  end loop;
  update public.work_schedules set break_minutes_snapshot=30,scheduled_end_at=end_at where id=overnight;
  insert into public.attendance_sessions(schedule_id,employee_id,branch_id,original_assignment_id,state,checked_in_at,
    checked_out_at,checkout_deadline_at,closed_at,closure_reason,policy_version,check_in_timing,check_out_timing)
    values(overnight,worker,branch,assignment,'COMPLETED',start_at-interval '10 min',end_at+interval '1 hour',end_at+interval '2 hours',end_at+interval '1 hour','CHECKED_OUT',1,'ON_TIME','LATE_OUT');
  -- Direct punches beyond both edges stay visible but do not expand scheduled credit.
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',worker::text,true);
  select * into strict part from public.timesheet_live_credit(array[overnight]);
  if part.regular_minutes<>330 or part.outside_minutes<>0 or part.overtime_minutes<>0
    or part.effective_out<>end_at+interval '1 hour' then raise exception 'Direct credit mismatch'; end if;
  select * into strict part from public.attendance_credit_parts(overnight,start_at,end_at+interval '1 hour',true);
  if part.inside<>330 or part.outside<>60 then raise exception 'Lost approved outside time'; end if;
  reset role;
  insert into public.employee_requests(employee_id,branch_id,schedule_id,kind,reason,proposed_in,proposed_out,
    work_date,supplemental_type,status,decided_at,decided_by)
  values(worker,branch,overnight,'ADJUSTMENT','OT overlap',end_at-interval '30 minutes',end_at+interval '30 minutes',
    work_day,'OVERTIME','APPROVED',now(),admin_id);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',manager_id::text,true);
  select * into strict part from public.timesheet_live_credit(array[overnight]);
  if part.regular_minutes<>300 or part.outside_minutes<>0 or part.overtime_minutes<>60 then raise exception 'OT duplicated'; end if;
  if exists(select from public.timesheet_live_credit(array[other_schedule])) then raise exception 'Cross-branch access'; end if;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform public.timesheet_confirm_zero(missing,'No evidence');
  perform public.sheet_dispatch(branch,month_start,'SEND');
  perform set_config('request.jwt.claim.sub',worker::text,true);
  perform public.sheet_reply((public.sheet_read(branch,month_start)->'reviews'->0->>'id')::uuid,1);
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  if exists(select from public.timesheet_review(branch,month_start)) then raise exception 'Unexpected blocker'; end if;
  perform public.timesheet_set_closed(branch,month_start,true,0,null,
    '{"employees":1,"scheduled":660,"credited":360,"supplemental":0,"overtime":60}'::jsonb);
  if not exists(select from public.timesheet_finalized_rows where row_id=overnight and credited_minutes=360
    and overtime_minutes=60 and effective_out=end_at+interval '1 hour') then raise exception 'Snapshot mismatch'; end if;
end;
$$;
rollback;
