-- Run in the isolated PGlite fixture after the deterministic pg_temp.punch helper.
do $$
declare
  boss uuid:=gen_random_uuid(); worker uuid:=gen_random_uuid(); branch uuid:=gen_random_uuid();
  template uuid:=gen_random_uuid(); assignment uuid; sid uuid; rev bigint;
  d date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
  m date:=(date_trunc('month',d)-interval '1 month')::date;
  ot_id uuid:=gen_random_uuid(); draft jsonb;
  sample record; entered timestamptz; departed timestamptz; actual int; report jsonb;
begin
  insert into auth.users(id,email) values(boss,'admin-grace@test.local'),(worker,'worker-grace@test.local');
  update public.profiles set role='ADMIN' where id=boss;
  perform set_config('request.jwt.claim.sub',boss::text,true);
  insert into public.employees(user_id,employee_code,employment_type,start_date) values(worker,'GRACE-E','FULL_TIME',m);
  insert into public.branches(id,branch_code,name,latitude,longitude) values(branch,'GRACE','Grace',10,106);
  insert into public.branch_assignments(user_id,branch_id,assigned_at) values(worker,branch,m) returning id into assignment;
  insert into public.shifts(id,branch_id,code,name,start_time,end_time) values(template,branch,'DAY','Day','09:00','16:00');
  insert into private.attendance_limits(effective_date,early_in_minutes,late_in_minutes,last_in_minutes,checkout_minutes,early_out_minutes)
    values(m,15,5,60,120,5) returning revision into rev;

  for sample in select * from (values
    ('08:45','16:00',420,false,false),('09:00','16:00',420,false,false),
    ('09:02','16:00',420,false,false),('09:05','16:00',420,false,false),
    ('09:05:59.999','16:00',420,false,false),('09:06','16:00',414,true,false),
    ('09:30','16:00',390,true,false),('09:00','15:55',420,false,false),
    ('09:00','15:54',414,false,true),('09:03','15:57',420,false,false),
    ('09:10','15:50',400,true,true),('09:30','16:30',390,true,false),
    ('08:45','16:30',420,false,false),('09:06:45','16:00',414,true,false)
  ) t(arrival,departure,minutes,late,early) loop
    d:=d+1;
    entered:=(d+sample.arrival::time) at time zone 'Asia/Ho_Chi_Minh';
    departed:=(d+sample.departure::time) at time zone 'Asia/Ho_Chi_Minh';
    insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
      shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
      values(worker,branch,template,d,(d+time '09:00') at time zone 'Asia/Ho_Chi_Minh',
        (d+time '16:00') at time zone 'Asia/Ho_Chi_Minh','DAY','Day',0) returning id into sid;
    perform pg_temp.punch(worker,sid,'CHECK_IN',entered);
    if report is null then
      perform set_config('request.jwt.claim.sub',worker::text,true);
      report:=public.payroll_mine(date_trunc('month',d)::date);
      if not (report @> '[{"regular":0,"shifts":0,"total":0,"active":[{"minutes":0,"hourly":null,"amount":null}]}]')
        then raise exception 'Open shift counted %',report; end if;
    end if;
    perform pg_temp.punch(worker,sid,'CHECK_OUT',departed);
    if not exists(select from public.attendance_sessions where schedule_id=sid
      and checked_in_at=entered and checked_out_at=departed and limits_revision=rev
      and check_in_timing=case when sample.late then 'LATE_IN' else 'ON_TIME' end
      and check_out_timing=case when sample.early then 'EARLY_OUT' else 'ON_TIME' end)
      then raise exception 'Timing mismatch %',sample; end if;
    set local role authenticated;
    perform set_config('request.jwt.claim.sub',worker::text,true);
    select regular_minutes+outside_minutes into strict actual from public.timesheet_live_credit(array[sid]);
    if actual is distinct from sample.minutes then raise exception 'Bad credit % for %',actual,sample; end if;
    select inside+outside into strict actual from public.attendance_credit_parts(sid,entered,departed,true);
    if actual is distinct from sample.minutes then raise exception 'Bad correction % for %',actual,sample; end if;
    reset role;
    perform set_config('request.jwt.claim.sub',boss::text,true);
  end loop;
  if (select inside from public.attendance_credit_parts(sid,entered,null,false))<>0 then raise exception 'Missing out'; end if;
  entered:=(m+time '09:02:42') at time zone 'Asia/Ho_Chi_Minh';
  departed:=(m+time '16:00') at time zone 'Asia/Ho_Chi_Minh';
  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
    values(worker,branch,template,m,(m+time '09:00') at time zone 'Asia/Ho_Chi_Minh',departed,'DAY','Day',0) returning id into sid;
  -- Roll back only this expired OPEN fixture before testing the completed shift.
  begin
    insert into public.attendance_sessions(schedule_id,employee_id,branch_id,original_assignment_id,state,
      checked_in_at,checkout_deadline_at,policy_version,check_in_timing,limits_revision)
      values(sid,worker,branch,assignment,'OPEN',entered,departed+interval '2 hours',1,'ON_TIME',rev);
    select x into strict draft from jsonb_array_elements(public.payroll_read(branch,m)->'rows') x
      where x->>'employee'=worker::text;
    if draft->'active' is distinct from '[]'::jsonb or draft->'lines' is distinct from '[]'::jsonb
      or not (draft @> '{"total":0,"regular":0,"ot":0}') then raise exception 'Expired shift paid %',draft; end if;
    raise sqlstate 'ZX001';
  exception when sqlstate 'ZX001' then null; end;
  insert into public.attendance_sessions(schedule_id,employee_id,branch_id,original_assignment_id,state,checked_in_at,
    checked_out_at,checkout_deadline_at,closed_at,closure_reason,policy_version,check_in_timing,check_out_timing,limits_revision)
    values(sid,worker,branch,assignment,'COMPLETED',entered,departed,departed+interval '2 hours',departed,'CHECKED_OUT',1,'ON_TIME','ON_TIME',rev);
  insert into private.attendance_limits(effective_date,early_in_minutes,late_in_minutes,last_in_minutes,checkout_minutes,early_out_minutes)
    values(m+1,15,0,60,120,0);
  set local role authenticated;
  perform public.pay_rate_add(worker,m,25000,null);
  perform public.attendance_correction_apply(gen_random_uuid(),worker,branch,m+1,null,'UNASSIGNED',
    entered+interval '1 day',entered+interval '1 day 1 hour','Supplement',null,null);
  if not (public.payroll_read(branch,m)->'rows' @> '[{"regular":480,"total":200000}]')
    then raise exception 'Supplement pay'; end if;
  perform public.attendance_correction_revoke((select id from public.attendance_corrections where employee_id=worker and work_date=m+1),'Test reversal');
  report:=public.payroll_read(branch,m);
  if report->>'version' is not null or report->>'status' is distinct from 'DRAFT'
    or (report->'rows'->0->>'total')::integer is distinct from 175000 then raise exception 'Wrong live pay %',report; end if;
  perform public.attendance_correction_apply(ot_id,worker,branch,m,sid,'OVERTIME',departed,
    departed+interval '2 hours','Approved OT',null,null);
  if not (public.payroll_read(branch,m)->'rows' @> '[{"regular":420,"ot":120,"shifts":1}]')
    then raise exception 'OT duplicated or omitted'; end if;
  perform public.attendance_correction_revoke(ot_id,'Restore original attendance');
  draft:=public.payroll_read(branch,m)->'rows'->0;
  perform public.sheet_dispatch(branch,m,'SEND');
  perform set_config('request.jwt.claim.sub',worker::text,true);

  if (public.payroll_mine(m)->0->>'total')::integer is distinct from 175000 then raise exception 'Reconciliation pay'; end if;
  perform public.sheet_reply((public.sheet_read(branch,m)->'reviews'->0->>'id')::uuid,1);
  perform set_config('request.jwt.claim.sub',boss::text,true);
  perform public.timesheet_set_closed(branch,m,true,0,null,'{"employees":1,"scheduled":420,"credited":420,"supplemental":0,"overtime":0}');
  if not exists(select from public.timesheet_finalized_rows where row_id=sid and minute_grace and credited_minutes=420
    and effective_in=entered and effective_out=departed) then raise exception 'Wrong closing'; end if;
  select regular_minutes into strict actual from public.timesheet_live_credit(array[sid]);
  if actual is distinct from 420 then raise exception 'Wrong finalized live credit'; end if;
  report:=public.payroll_read(branch,m);
  perform public.payroll_change(branch,m,'CLOSE',report->>'token',null);
  perform set_config('request.jwt.claim.sub',worker::text,true);
  if (public.payroll_mine(m)->0->>'total')::integer is distinct from 175000 then raise exception 'Wrong pay'; end if;
  if (public.payroll_mine(m)->0 @> draft) is not true then raise exception 'Closing changed slip'; end if;
  reset role;
end $$;
rollback;
