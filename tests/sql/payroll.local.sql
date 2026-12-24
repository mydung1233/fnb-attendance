begin;
do $$
declare
  boss uuid:=gen_random_uuid(); mgr uuid:=gen_random_uuid(); worker uuid:=gen_random_uuid();
  b uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); m date:='2020-01-01';
  template uuid; schedule uuid; minutes_worked integer;
  report jsonb; slip jsonb; token text; sample record;
begin
  insert into auth.users(id,email) values(boss,'boss@test.local'),(mgr,'manager@test.local'),(worker,'worker@test.local');
  update public.profiles set role='ADMIN' where id=boss;
  update public.profiles set role='MANAGER' where id=mgr;
  insert into public.employees(user_id,employee_code,employment_type,start_date) values
    (worker,'NV01','FULL_TIME',m),(mgr,'QL01','FULL_TIME',m);
  insert into public.branches(id,branch_code,name,latitude,longitude) values
    (b,'AA','Test A',10,106),(other,'BB','Test B',10,106);
  insert into public.branch_assignments(user_id,branch_id,assigned_at) values(mgr,b,m),(worker,other,m+19);
  perform set_config('request.jwt.claim.sub',boss::text,true);
  -- Feed the existing credit RPC with valid timestamps, without bypassing punch gates in the app.
  for sample in select * from (values
    ('08:00','13:00',13,0,false,125000),('07:45','13:00',13,0,false,125000),
    ('08:05','13:00',13,0,false,125000),('08:30','13:00',13,0,false,112500),
    ('09:00','13:00',13,0,false,100000),('08:00','12:00',13,0,false,100000),
    ('08:00','14:00',13,0,false,125000),('08:00','17:00',17,60,false,200000),
    ('08:00','17:00',17,60,true,225000)
  ) t(arrival,departure,finish,rest,paid,amount) loop
    template:=gen_random_uuid();
    insert into public.shifts(id,branch_id,code,name,start_time,end_time,break_minutes,break_offset,break_paid)
      values(template,b,left(template::text,12),'Test','08:00',make_time(sample.finish,0,0),sample.rest,
        case when sample.rest>0 then 240 end,sample.paid);
    insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
      shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
      values(worker,b,template,m,(m+time '08:00') at time zone 'Asia/Ho_Chi_Minh',
        (m+make_time(sample.finish,0,0)) at time zone 'Asia/Ho_Chi_Minh','A','Test',sample.rest) returning id into schedule;
    select inside into strict minutes_worked from public.attendance_credit_parts(schedule,
      (m+sample.arrival::time) at time zone 'Asia/Ho_Chi_Minh',(m+sample.departure::time) at time zone 'Asia/Ho_Chi_Minh',false);
    if round(minutes_worked*25000::numeric/60)<>sample.amount then raise exception 'Example failed %',sample; end if;
    update public.work_schedules set status='CANCELLED',cancelled_by=boss,cancelled_at=now(),cancel_reason='fixture' where id=schedule;
  end loop;
  update public.employees set is_active=false where user_id=worker;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',boss::text,true);
  report:=public.payroll_read(b,m);
  begin
    perform public.payroll_change(b,m,'CLOSE',report->>'token',null);
    raise exception 'Closed before timesheet';
  exception when invalid_parameter_value then null; end;
  reset role;
  perform public.sheet_dispatch(b,m,'SEND');
  insert into public.timesheet_periods values(b,m,1,true);
  insert into public.timesheet_closing_history(branch_id,month,version,action,actor_id,credited_minutes)
    values(b,m,1,'CLOSE',boss,6600);
  insert into public.timesheet_snapshot_rows(branch_id,month,version,row_id,employee_id,work_date,
    scheduled_minutes,supplemental_minutes,adjusted_minutes,overtime_minutes,credited_minutes,credited_ranges)
    select b,m,1,gen_random_uuid(),worker,m+i,300,0,0,0,300,'{}' from generate_series(0,21) i;
  set local role authenticated;
  perform public.pay_rate_add(mgr,m,30000,null);
  report:=public.payroll_read(b,m);
  if report->>'status'<>'INCOMPLETE' then raise exception 'Missing rate'; end if;
  begin
    perform public.payroll_change(b,m,'CLOSE',report->>'token',null);
    raise exception 'Closed missing wages';
  exception when invalid_parameter_value then null; end;
  perform public.pay_rate_add(worker,m,25000,null);
  reset role;
  for sample in select * from (values(300,125000),(295,122917),(270,112500),(240,100000),
    (420,175000),(390,162500),(480,200000),(540,225000)) t(minutes,amount) loop
    update public.timesheet_snapshot_rows set credited_minutes=case when work_date=m then sample.minutes else 0 end;
    select item into strict slip from jsonb_array_elements(public.payroll_read(b,m)->'rows') item where item->>'employee'=worker::text;
    if (slip->>'total')::int<>sample.amount then raise exception 'Bad example %',sample; end if;
  end loop;
  update public.timesheet_snapshot_rows set credited_minutes=1;
  select item into strict slip from jsonb_array_elements(public.payroll_read(b,m)->'rows') item where item->>'employee'=worker::text;
  if (slip->>'total')::int<>9167 then raise exception 'Premature rounding'; end if;
  update public.timesheet_snapshot_rows set credited_minutes=300,overtime_minutes=case when work_date=m then 60 else 0 end;
  perform public.pay_factor_add(1.5);
  select item into strict slip from jsonb_array_elements(public.payroll_read(b,m)->'rows') item where item->>'employee'=worker::text;
  if (slip->>'total')::int<>2762500 or (slip->>'otPay')::int<>37500 then raise exception 'OT counted twice'; end if;
  update public.timesheet_snapshot_rows set overtime_minutes=120 where work_date=m;
  select item into strict slip from jsonb_array_elements(public.payroll_read(b,m)->'rows') item where item->>'employee'=worker::text;
  if (slip->>'otPay')::int is distinct from 75000 then raise exception 'Two hours OT'; end if;
  update public.timesheet_snapshot_rows set overtime_minutes=60 where work_date=m;
  perform public.pay_factor_add(1);
  update public.timesheet_snapshot_rows set work_date=work_date+3 where work_date>=m+12;
  set local role authenticated;
  token:=public.payroll_read(b,m)->>'token';
  perform public.pay_rate_add(worker,m+15,30000,null);
  begin perform public.payroll_change(b,m,'CLOSE',token,null); raise exception 'Stale rates';
  exception when serialization_failure then null; end;
  report:=public.payroll_read(b,m);
  if report->>'status'<>'DRAFT' then raise exception 'No draft'; end if;
  perform set_config('request.jwt.claim.sub',mgr::text,true);
  perform public.payroll_read(b,m);
  begin perform public.pay_factor_add(2); raise exception 'Manager OT edit'; exception when insufficient_privilege then null; end;
  begin perform public.payroll_read(other,m); raise exception 'Other branch'; exception when insufficient_privilege then null; end;
  begin perform public.payroll_change(b,m,'CLOSE',report->>'token',null); raise exception 'Manager close'; exception when insufficient_privilege then null; end;
  begin perform public.pay_rate_add(worker,m,1,null); raise exception 'Manager edit'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',worker::text,true);
  begin perform public.payroll_read(b,m); raise exception 'Employee list'; exception when insufficient_privilege then null; end;
  begin perform public.pay_rate_history(mgr); raise exception 'Employee snoop'; exception when insufficient_privilege then null; end;
  if jsonb_array_length(public.pay_rate_history(worker)->'rates')<>2 then raise exception 'Missing own rates'; end if;
  slip:=public.payroll_mine(m);
  if not exists(select from jsonb_array_elements(slip) x where x->>'status'='DRAFT')
    or exists(select from jsonb_array_elements(slip) x where x->>'employee'<>auth.uid()::text)
    then raise exception 'Own draft %',slip; end if;
  perform set_config('request.jwt.claim.sub',boss::text,true);
  perform public.payroll_change(b,m,'CLOSE',report->>'token',null);
  begin perform public.payroll_change(b,m,'CLOSE',report->>'token',null); raise exception 'Duplicate'; exception when serialization_failure then null; end;
  begin perform public.timesheet_set_closed(b,m,false,1,'Test',null); raise exception 'Source reopened';
  exception when object_not_in_prerequisite_state then null; end;
  token:=public.payroll_read(b,m)->>'token';
  begin perform public.payroll_change(b,m,'REOPEN',token,' '); raise exception 'Missing reason'; exception when invalid_parameter_value then null; end;
  perform public.payroll_change(b,m,'REOPEN',token,'Đối chiếu');
  perform public.payroll_change(b,m,'CLOSE',public.payroll_read(b,m)->>'token',null);
  token:=public.payroll_read(b,m)->>'token';
  perform public.pay_rate_add(worker,m,99999,null);
  perform public.payroll_change(b,m,'PAY',token,null);
  begin perform public.payroll_change(b,m,'REOPEN',token,'test'); raise exception 'Reopen paid'; exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claim.sub',worker::text,true);
  select jsonb_agg(x) into strict slip from jsonb_array_elements(public.payroll_mine(m)) x where x->>'branchId'=b::text;
  if coalesce(jsonb_array_length(slip),0)<>1 or slip->0->>'status'<>'PAID' or (slip->0->>'total')::int<>3000000
    or (select count(*) from public.payroll_notifications)<>3 then raise exception 'Wrong slip %',slip; end if;
  reset role;
  begin update public.timesheet_periods set closed=false where branch_id=b; raise exception 'Unlocked paid source';
  exception when object_not_in_prerequisite_state then null; end;
end $$;
rollback;
