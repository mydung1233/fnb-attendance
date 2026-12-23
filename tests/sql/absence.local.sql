begin;
do $$
declare
  boss uuid:=gen_random_uuid(); mgr uuid:=gen_random_uuid(); worker uuid:=gen_random_uuid();
  b uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); m date:=date_trunc('month',now() at time zone 'Asia/Ho_Chi_Minh')::date;
  second_shift uuid; boss_shift uuid; template uuid; schedule uuid; minutes_worked integer;
  report jsonb; slip jsonb; token text; sample record;
begin
  insert into auth.users(id,email) values(boss,'boss@test.local'),(mgr,'manager@test.local'),(worker,'worker@test.local');
  update public.profiles set role='ADMIN' where id=boss;
  update public.profiles set role='MANAGER' where id=mgr;
  insert into public.employees(user_id,employee_code,employment_type,start_date) values
    (worker,'NV01','FULL_TIME',m),(mgr,'QL01','FULL_TIME',m);
  insert into public.branches(id,branch_code,name,latitude,longitude) values
    (b,'AA','Test A',10,106),(other,'BB','Test B',10,106);
  insert into public.branch_assignments(user_id,branch_id,assigned_at) values(mgr,b,m),(worker,b,m);
  perform set_config('request.jwt.claim.sub',boss::text,true);

  insert into public.shifts(branch_id,code,name,start_time,end_time) values(b,'AM','Morning','00:00','00:01') returning id into template;
  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
    values(worker,b,template,m,m::timestamp at time zone 'Asia/Ho_Chi_Minh',
    (m+time '00:01') at time zone 'Asia/Ho_Chi_Minh','AM','Morning',0) returning id into schedule;
  insert into public.shifts(branch_id,code,name,start_time,end_time) values(b,'AX','Second','00:01','00:02') returning id into template;
  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
    values(worker,b,template,m,(m+time '00:01') at time zone 'Asia/Ho_Chi_Minh',
      (m+time '00:02') at time zone 'Asia/Ho_Chi_Minh','AX','Second',0) returning id into second_shift;
  insert into public.shifts(branch_id,code,name,start_time,end_time) values(other,'BX','Other','00:00','00:01') returning id into template;
  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
    values(worker,other,template,m+1,(m+1)::timestamp at time zone 'Asia/Ho_Chi_Minh',
      (m+1+time '00:01') at time zone 'Asia/Ho_Chi_Minh','AM','Morning',0) returning id into boss_shift;
  perform set_config('request.jwt.claim.sub',mgr::text,true);
  select jsonb_build_array(jsonb_build_object('id',schedule,'token',s.token)) into strict report from public.timesheet_zero_status(array[schedule]) s where eligible;
  perform set_config('request.jwt.claim.sub',worker::text,true);
  begin perform public.timesheet_absence_set(report,false,'test');raise exception 'employee';exception when insufficient_privilege then null;end;
  perform set_config('request.jwt.claim.sub',mgr::text,true);
  begin perform public.timesheet_close_early(b,m,0,'test',null);raise exception 'manager';exception when insufficient_privilege then null;end;
  begin perform public.timesheet_absence_set(report||jsonb_build_array(jsonb_build_object('id',boss_shift,'token','bad')),false,'test');
    raise exception 'outside branch';exception when insufficient_privilege then null;end;
  begin perform public.timesheet_absence_set(report||report,false,'test');raise exception 'duplicate';exception when invalid_parameter_value then null;end;
  begin perform public.timesheet_absence_set(report,false,' ');raise exception 'blank';exception when invalid_parameter_value then null;end;
  insert into public.employee_requests(employee_id,branch_id,schedule_id,kind,reason,proposed_in,proposed_out)
    select worker,b,schedule,'ADJUSTMENT','Fixture pending',scheduled_start_at,scheduled_end_at from public.work_schedules where id=schedule;
  begin perform public.timesheet_absence_set(report,false,'test');raise exception 'pending';exception when serialization_failure then null;end;
  update public.employee_requests set status='REJECTED',decided_at=now(),decided_by=boss where schedule_id=schedule;
  perform public.timesheet_absence_set(report,false,'test');
  select jsonb_build_array(jsonb_build_object('id',schedule,'token',s.token)) into strict slip from public.timesheet_zero_status(array[schedule]) s where can_cancel;
  perform public.timesheet_absence_set(slip,true,null);
  begin perform public.timesheet_absence_set(report,false,'test');raise exception 'stale';exception when serialization_failure then null;end;
  if not exists(select from private.timesheet_zero_history where schedule_id=schedule and action='CANCEL') then raise exception 'audit';end if;
  perform set_config('request.jwt.claim.sub',boss::text,true);
  select jsonb_agg(jsonb_build_object('id',s.schedule_id,'token',s.token)) into report
    from public.timesheet_zero_status(array[schedule,second_shift]) s where eligible;
  if jsonb_array_length(report)<>2 then raise exception 'bulk eligibility';end if;
  begin perform public.timesheet_close_early(b,m,0,'test',null);raise exception 'missing';exception when invalid_parameter_value then null;end;
  perform public.timesheet_absence_set(report,false,'test');
  begin perform public.timesheet_close_early(b,m,0,' ',null);raise exception 'note';exception when invalid_parameter_value then null;end;
  perform public.sheet_dispatch(b,m,'SEND');
  perform set_config('request.jwt.claim.sub',worker::text,true);
  perform public.sheet_reply((public.sheet_read(b,m)->'reviews'->0->>'id')::uuid,1);
  perform set_config('request.jwt.claim.sub',boss::text,true);
  perform public.timesheet_close_early(b,m,0,'test','{"employees":1,"scheduled":2,"credited":0,"supplemental":0,"overtime":0}');
  if not exists(select from public.timesheet_closing_history where branch_id=b and early and credited_minutes=0) then raise exception 'history';end if;
  begin update public.work_schedules set work_date=m+1 where id=schedule;raise exception 'unlocked';exception when sqlstate '55000' then null;end;
  begin perform public.timesheet_absence_set(report,true,null);raise exception 'cancel locked';exception when serialization_failure then null;end;
  begin
    insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
      shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
      select employee_id,branch_id,shift_id,m+2,scheduled_start_at+interval '2 days',scheduled_end_at+interval '2 days',
        shift_code_snapshot,shift_name_snapshot,0 from public.work_schedules where id=schedule;
    raise exception 'insert after close';
  exception when sqlstate '55000' then null;end;
  begin perform public.timesheet_close_early(other,(m+interval '1 month')::date,0,'test',null);raise exception 'future';exception when invalid_parameter_value then null;end;
  perform public.pay_rate_add(worker,m,25000,null);
  perform public.pay_rate_add(mgr,m,25000,null);
  select item into strict slip from jsonb_array_elements(public.payroll_read(b,m)->'rows') item where item->>'employee'=worker::text;
  if (slip->>'total')::int<>0 or slip::text not like '%Vắng không phép%' then raise exception 'wrong pay %',slip;end if;
end $$;
rollback;
