begin;
do $$
declare
  boss uuid:=gen_random_uuid(); worker uuid:=gen_random_uuid(); mgr uuid:=gen_random_uuid();
  b uuid:=gen_random_uuid(); m date:='2020-02-01';
  report jsonb; slip jsonb; old_slips jsonb; first_run uuid; item uuid; token text;
begin
  insert into auth.users(id,email) values(boss,'boss@example.test'),(worker,'worker@example.test'),(mgr,'mgr@example.test');
  update public.profiles set role='ADMIN' where id=boss;
  update public.profiles set role='MANAGER' where id=mgr;
  insert into public.employees(user_id,employee_code,employment_type,start_date) values
    (worker,'NV01','FULL_TIME',m),(mgr,'QL01','FULL_TIME',m);
  insert into public.branches(id,branch_code,name,latitude,longitude) values(b,'AA','A',10,106);
  insert into public.branch_assignments(user_id,branch_id,assigned_at) values(mgr,b,m),(worker,b,m);
  perform set_config('request.jwt.claim.sub',boss::text,true);
  perform public.sheet_dispatch(b,m,'SEND');
  insert into public.timesheet_periods values(b,m,1,true);
  insert into public.timesheet_closing_history(branch_id,month,version,action,actor_id,credited_minutes)
    values(b,m,1,'CLOSE',boss,6400);
  insert into public.timesheet_snapshot_rows(branch_id,month,version,row_id,employee_id,work_date,
    scheduled_minutes,supplemental_minutes,adjusted_minutes,overtime_minutes,credited_minutes,credited_ranges)
    select b,m,1,gen_random_uuid(),worker,m+i,300,0,0,20,320,'{}'::tstzmultirange from generate_series(0,19) i
    union all select b,m,1,gen_random_uuid(),mgr,m,300,0,0,0,0,'{}';
  set local role authenticated;
  perform public.pay_rate_add(worker,m,30000,null);
  report:=public.payroll_read(b,m);
  token:=report->>'token';
  if report->>'status'<>'DRAFT' then raise exception 'Zero credit requires rate'; end if;
  begin perform public.payroll_addition_change(b,m,token,'ADD',array[worker,boss],null,'BONUS','Thưởng khác',1);
    raise exception 'Out of scope'; exception when invalid_parameter_value then null; end;
  begin perform public.payroll_addition_change(b,m,token,'ADD',array[worker,worker],null,'BONUS','Thưởng khác',1);
    raise exception 'Duplicate person'; exception when invalid_parameter_value then null; end;
  begin perform public.payroll_addition_change(b,m,token,'ADD',array[worker],null,'BONUS','Thưởng khác',1.5);
    raise exception 'Fraction'; exception when invalid_parameter_value then null; end;
  begin perform public.payroll_addition_change(b,m,token,'ADD',array[worker],null,'BONUS','Thưởng khác',0);
    raise exception 'Zero'; exception when invalid_parameter_value then null; end;
  begin perform public.payroll_addition_change(b,m,token,'ADD',array[worker],null,'ALLOWANCE','Thưởng khác',100);
    raise exception 'Bad group'; exception when invalid_parameter_value then null; end;
  perform public.payroll_addition_change(b,m,token,'ADD',array[worker,mgr],null,'ALLOWANCE','Phụ cấp ăn uống',200000,'Lunch');
  begin perform public.payroll_change(b,m,'CLOSE',token,null); raise exception 'Stale close'; exception when serialization_failure then null; end;
  begin perform public.payroll_addition_change(b,m,token,'ADD',array[worker,mgr],null,'ALLOWANCE','Phụ cấp ăn uống',200000,'Lunch');
    raise exception 'Replay'; exception when serialization_failure then null; end;
  token:=public.payroll_read(b,m)->>'token';
  perform public.payroll_addition_change(b,m,token,'ADD',array[worker],null,'BONUS','Thưởng chuyên cần',300000);
  token:=public.payroll_read(b,m)->>'token';
  begin perform public.payroll_addition_change(b,m,token,'ADD',array[mgr,worker],null,'BONUS','Thưởng chuyên cần',300000);
    raise exception 'Partial duplicate'; exception when invalid_parameter_value then null; end;
  perform public.payroll_addition_change(b,m,token,'ADD',array[worker],null,'BONUS','Thưởng hiệu suất',50000);
  select x into strict slip from jsonb_array_elements(public.payroll_read(b,m)->'rows') x where x->>'employee'=worker::text;
  select (x->>'id')::uuid into strict item from jsonb_array_elements(slip->'additions') x where x->>'kind'='Thưởng hiệu suất';
  perform public.payroll_addition_change(b,m,public.payroll_read(b,m)->>'token','EDIT',array[worker],item,'BONUS','Thưởng hiệu suất',100000,'Good');
  report:=public.payroll_read(b,m);
  token:=report->>'token';
  select x into strict slip from jsonb_array_elements(report->'rows') x where x->>'employee'=worker::text;
  if not slip @> '{"normalPay":3000000,"otPay":200000,"bonus":400000,"allowance":200000,"total":3800000}'
     or jsonb_array_length(slip->'additions')<>3 then raise exception 'Wrong total %',slip; end if;
  perform set_config('request.jwt.claim.sub',mgr::text,true);
  begin perform public.payroll_addition_change(b,m,token,'CANCEL',array[worker],item);
    raise exception 'Manager edit'; exception when insufficient_privilege then null; end;
  slip:=public.payroll_mine(m);
  if not exists(select from jsonb_array_elements(slip) x where x->>'status'='DRAFT')
    or exists(select from jsonb_array_elements(slip) x where x->>'employee'<>auth.uid()::text)
    then raise exception 'Own draft %',slip; end if;
  perform set_config('request.jwt.claim.sub',worker::text,true);
  begin perform public.payroll_addition_change(b,m,token,'CANCEL',array[worker],item);
    raise exception 'Employee edit'; exception when insufficient_privilege then null; end;
  begin perform 1 from private.pay_additions; raise exception 'Direct access'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',boss::text,true);
  perform public.payroll_change(b,m,'CLOSE',token,null);
  token:=public.payroll_read(b,m)->>'token';
  first_run:=token::uuid;
  old_slips:=public.payroll_read(b,m)->'rows';
  begin perform public.payroll_addition_change(b,m,token,'CANCEL',array[worker],item);
    raise exception 'Closed'; exception when object_not_in_prerequisite_state then null; end;
  perform set_config('request.jwt.claim.sub',mgr::text,true);
  slip:=public.payroll_mine(m);
  if jsonb_array_length(slip)<>1 or not (slip->0 @> '{"total":200000,"bonus":0,"allowance":200000,"missing":false,"additions":[{"note":"Lunch"}]}')
    then raise exception 'Zero-hour slip %',slip; end if;
  perform set_config('request.jwt.claim.sub',boss::text,true);
  perform public.payroll_change(b,m,'REOPEN',token,'Test');
  perform public.payroll_addition_change(b,m,public.payroll_read(b,m)->>'token','CANCEL',array[worker],item);
  perform public.payroll_change(b,m,'CLOSE',public.payroll_read(b,m)->>'token',null);
  token:=public.payroll_read(b,m)->>'token';
  perform public.payroll_change(b,m,'PAY',token,null);
  begin perform public.payroll_addition_change(b,m,token,'CANCEL',array[worker],item);
    raise exception 'Paid'; exception when object_not_in_prerequisite_state then null; end;
  perform set_config('request.jwt.claim.sub',worker::text,true);
  slip:=public.payroll_mine(m);
  if jsonb_array_length(slip)<>1 or not (slip->0 @> '{"status":"PAID","total":3700000,"bonus":300000}') then raise exception 'Reclose'; end if;
  reset role;
  if (select slips from private.pay_runs where id=first_run) is distinct from old_slips
    or (select count(*) from private.pay_additions where id=item and actor=boss)<>3 then raise exception 'History'; end if;
  -- A later month does not inherit grants. A transfer must not hide an existing
  -- grant or allow the old branch to issue additional grants without a sheet.
  m:=(m+interval '1 month')::date;
  perform set_config('request.jwt.claim.sub',boss::text,true);
  report:=public.payroll_read(b,m);
  if exists(select from jsonb_array_elements(report->'rows') x where x->'additions'<>'[]'::jsonb)
    then raise exception 'Recurring grant'; end if;
  perform public.payroll_addition_change(b,m,report->>'token','ADD',array[worker],null,'BONUS','Thưởng ngày lễ',100000);
  perform public.payroll_addition_change(b,m,public.payroll_read(b,m)->>'token','ADD',array[worker],null,'ALLOWANCE','Phụ cấp ăn uống',50000);
  select x into strict slip from jsonb_array_elements(public.payroll_read(b,m)->'rows') x where x->>'employee'=worker::text;
  if slip->'lines' is distinct from '[]'::jsonb or not (slip @> '{"bonus":100000,"allowance":50000,"total":150000,"shifts":0,"fallbackHourly":30000}')
    then raise exception 'Empty shift or lost additions %',slip; end if;
  update public.branch_assignments set ended_at=m+1 where user_id=worker and branch_id=b;
  report:=public.payroll_read(b,m);
  if not (report->'rows' @> '[{"bonus":100000}]'::jsonb) then raise exception 'Lost grant'; end if;
  begin perform public.payroll_addition_change(b,m,report->>'token','ADD',array[worker],null,'BONUS','Thưởng khác',50000);
    raise exception 'Transferred employee'; exception when invalid_parameter_value then null; end;
end $$;
rollback;
