begin;

do $$
declare
  employee uuid := gen_random_uuid();
  peer uuid := gen_random_uuid();
  manager uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  branch uuid := gen_random_uuid();
  other_branch uuid := gen_random_uuid();
  day_shift uuid := gen_random_uuid();
  evening_shift uuid := gen_random_uuid();
  original uuid;
  exchange_shift uuid;
  replacement_shift uuid;
  conflict uuid;
  reschedule_shift uuid;
  permission_shift uuid;
  leave_shift uuid;
  covered_leave_shift uuid;
  attachment text := employee::text || '/test-image';
  past_shift uuid;
  task uuid;
  new_shift uuid;
  request uuid;
  day date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  past_start timestamptz := ((day - 1) + time '08:00') at time zone 'Asia/Ho_Chi_Minh';
  past_end timestamptz := past_start + interval '6 hours';
  assignment uuid;
  item record;
  cell_schedule uuid;
  overlap_shift uuid := gen_random_uuid();
  cell_version timestamptz;
  cell_snapshot jsonb;
  kitchen uuid;
  service_department uuid;
  night_shift uuid;
  night_schedule uuid;
  target_schedule uuid;
  earlier uuid;
  later uuid;
  gap_start timestamptz := ((day - 2) + time '10:30') at time zone 'Asia/Ho_Chi_Minh';
  gap_end timestamptz := gap_start + interval '1 hour';
begin
  if not exists (select from pg_constraint where conrelid = 'public.employee_requests'::regclass
      and conname = 'employee_requests_schedule_id_employee_id_branch_id_fkey') then
    raise exception 'PostgREST schedule relationship is missing';
  end if;
  insert into auth.users(id,email) values (employee,'workflow-a@example.test'), (peer,'workflow-b@example.test'),
    (manager,'workflow-manager@example.test'), (outsider,'workflow-outsider@example.test');
  update public.profiles set role = 'MANAGER' where id = manager;
  insert into public.employees(user_id,employee_code,employment_type,start_date)
    values (employee,'WF-A','FULL_TIME',day-3),(peer,'WF-B','FULL_TIME',day-3),
      (manager,'WF-M','FULL_TIME',day-3),(outsider,'WF-X','FULL_TIME',day-3);
  insert into public.branches(id,branch_code,name,latitude,longitude) values
    (branch,'WF','Workflow fixture',10,106),(other_branch,'WF-OTHER','Other branch',10,106);
  insert into public.branch_assignments(user_id,branch_id,assigned_at) values (employee,branch,day-3) returning id into assignment;
  insert into public.branch_assignments(user_id,branch_id,assigned_at) values (peer,branch,day-3),(manager,branch,day-3);
  insert into public.shifts(id,branch_id,code,name,start_time,end_time) values
    (day_shift,branch,'DAY','Ngày','08:00','14:00'),(evening_shift,branch,'PM','Chiều','15:00','21:00');
  perform set_config('request.jwt.claim.sub',manager::text,true);
  original := public.phase3_work_schedule_create(employee,branch,day_shift,day+1);
  exchange_shift := public.phase3_work_schedule_create(peer,branch,evening_shift,day+1);
  replacement_shift := public.phase3_work_schedule_create(employee,branch,day_shift,day+2);
  conflict := public.phase3_work_schedule_create(peer,branch,day_shift,day+2);
  reschedule_shift := public.phase3_work_schedule_create(employee,branch,day_shift,day+3);
  permission_shift := public.phase3_work_schedule_create(employee,branch,day_shift,day+4);
  leave_shift := public.phase3_work_schedule_create(employee,branch,day_shift,day+5);
  covered_leave_shift := public.phase3_work_schedule_create(employee,branch,day_shift,day+6);
  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
    values (employee,branch,day_shift,day-1,past_start,past_end,'DAY','Ngày',0) returning id into past_shift;
  insert into public.attendance_sessions(schedule_id,employee_id,branch_id,original_assignment_id,state,checked_in_at,
    checkout_deadline_at,checked_out_at,closed_at,policy_version,check_in_timing,check_out_timing,closure_reason)
    values (past_shift,employee,branch,assignment,'COMPLETED',past_start,past_end+interval '2 hours',past_end,past_end,1,'ON_TIME','ON_TIME','CHECKED_OUT');
  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
    values (peer,branch,day_shift,day-2,gap_start-interval '2 hours',gap_start-interval '30 minutes','DAY','Ca sớm',0)
    returning id into earlier;
  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
    values (peer,branch,evening_shift,day-2,gap_end+interval '30 minutes',gap_end+interval '2 hours','PM','Ca muộn',0)
    returning id into later;
  insert into public.shift_tasks(schedule_id,title,assigned_by) values (past_shift,'Công việc đã qua',manager) returning id into task;

  set local role authenticated;
  perform public.shift_task_save(original,'ASSIGN',null,'Bàn giao');
  perform set_config('request.jwt.claim.sub',employee::text,true);
  perform public.shift_task_save(past_shift,'COMPLETE',task,'');
  if public.employee_shift_request_options(original)->>'departmentAssigned' <> 'false'
    or jsonb_array_length(public.employee_shift_request_options(original)->'exchanges') <> 0 then
    raise exception 'requester without a department was offered an exchange';
  end if;
  begin
    perform public.employee_shift_request_create(original,'EXCHANGE','Đổi',null,null,null,exchange_shift,null);
    raise exception 'unassigned employees could exchange';
  exception when check_violation then
    if sqlerrm <> 'SHIFT_REQUEST_DEPARTMENT_REQUIRED' then raise; end if;
  end;
  reset role;
  insert into public.departments(code,name) values ('WF-KITCHEN','Bếp thử nghiệm') returning id into kitchen;
  insert into public.departments(code,name) values ('WF-SERVICE','Phục vụ thử nghiệm') returning id into service_department;
  update public.employees set department_id = kitchen where user_id = employee;
  set local role authenticated;
  begin
    perform public.employee_shift_request_create(original,'REPLACEMENT','Nhờ thay',null,null,peer,null,null);
    raise exception 'unassigned counterpart could replace';
  exception when check_violation then
    if sqlerrm <> 'SHIFT_REQUEST_DEPARTMENT_REQUIRED' then raise; end if;
  end;
  reset role;
  update public.employees set department_id = service_department where user_id = peer;
  insert into public.shift_departments(shift_id,department_id) values (day_shift,kitchen),(day_shift,service_department);
  set local role authenticated;
  if jsonb_array_length(public.employee_shift_request_options(original)->'exchanges') <> 0
    or jsonb_array_length(public.employee_shift_request_options(original)->'employees') <> 0 then
    raise exception 'cross-department exchange or replacement was offered';
  end if;
  for item in select * from (values ('EXCHANGE',null::uuid,exchange_shift),('REPLACEMENT',peer,null::uuid))
      as pairs(kind,counterpart,schedule) loop
    begin
      perform public.employee_shift_request_create(original,item.kind,'Đề nghị',null,null,item.counterpart,item.schedule,null);
      raise exception 'cross-department request succeeded for a multi-department shift';
    exception when check_violation then
      if sqlerrm <> 'SHIFT_REQUEST_DEPARTMENT_MISMATCH' then raise; end if;
    end;
  end loop;
  reset role;
  update public.employees set department_id = kitchen where user_id = peer;
  update public.employees set is_active = false where user_id = peer;
  set local role authenticated;
  if jsonb_array_length(public.employee_shift_request_options(original)->'exchanges') <> 0
    or jsonb_array_length(public.employee_shift_request_options(original)->'employees') <> 0 then
    raise exception 'inactive counterpart was offered';
  end if;
  reset role;
  update public.employees set is_active = true where user_id = peer;
  set local role authenticated;
  if jsonb_array_length(public.employee_shift_request_options(original)->'exchanges') <> 1
    or public.employee_shift_request_options(original)->'exchanges'->0->>'id' <> exchange_shift::text
    or public.employee_shift_request_options(original)->'exchanges'->0->>'date' <> (day+1)::text then
    raise exception 'exchange options not visible for employee';
  end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  cell_schedule := public.phase3_work_schedule_create(employee,branch,evening_shift,day+1);
  perform set_config('request.jwt.claim.sub',employee::text,true);
  if jsonb_array_length(public.employee_shift_request_options(original)->'exchanges') <> 0 then
    raise exception 'exchange was offered when the requester is busy during the incoming shift';
  end if;
  begin
    perform public.employee_shift_request_create(original,'EXCHANGE','Đổi',null,null,null,exchange_shift,null);
    raise exception 'exchange conflicted with the requester schedule';
  exception when exclusion_violation then
    if sqlerrm <> 'SHIFT_REQUEST_CONFLICT' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.phase3_work_schedule_cancel(cell_schedule,'Giải phóng ca thử nghiệm');
  perform set_config('request.jwt.claim.sub',employee::text,true);
  request := public.employee_shift_request_create(original,'EXCHANGE','Đổi',null,null,null,exchange_shift,null);
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.shift_task_save(past_shift,'REVIEW',task,'Đã kiểm tra');
  begin
    perform public.employee_request_decide(request,true);
    raise exception 'premature manager approval succeeded';
  exception when invalid_parameter_value then
    if sqlerrm <> 'COUNTERPART_REQUIRED' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  if exists (select from public.employee_requests where id = request) then raise exception 'request leaked to outsider'; end if;
  begin
    perform public.employee_request_respond(request,true);
    raise exception 'outsider accepted request';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',peer::text,true);
  if not exists (select from public.employee_requests where id = request and schedule_label is not null and counterpart_label is not null)
    then raise exception 'counterpart cannot read exchange terms'; end if;
  reset role;
  insert into public.shift_departments(shift_id,department_id) values (evening_shift,service_department);
  set local role authenticated;
  begin
    perform public.employee_request_respond(request,true);
    raise exception 'acceptance ignored changed eligibility of the second shift';
  exception when check_violation then
    if sqlerrm <> 'SHIFT_DEPARTMENT_INELIGIBLE' then raise; end if;
  end;
  reset role;
  delete from public.shift_departments where shift_id = evening_shift;
  set local role authenticated;
  perform public.employee_request_respond(request,true);
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.employee_request_decide(request,true);
  select id into new_shift from public.work_schedules where assignment_request_id = request and employee_id = peer;
  if new_shift is null or (select count(*) from public.work_schedules where assignment_request_id = request) <> 2
    or not exists (select from public.shift_tasks where schedule_id = new_shift and title = 'Bàn giao')
    or (select count(*) from public.work_schedules where id in (original,exchange_shift) and status = 'CANCELLED') <> 2 then
    raise exception 'exchange did not update assignments and tasks atomically';
  end if;
  reset role;
  delete from public.shift_departments where shift_id = day_shift;
  set local role authenticated;

  perform set_config('request.jwt.claim.sub',employee::text,true);
  begin
    perform public.employee_shift_request_create(replacement_shift,'REPLACEMENT','Nhờ thay',null,null,peer,null,null);
    raise exception 'overlapping replacement was submitted';
  exception when exclusion_violation then
    if sqlerrm <> 'SHIFT_REQUEST_CONFLICT' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.phase3_work_schedule_cancel(conflict,'Giải phóng ca thử nghiệm');
  perform set_config('request.jwt.claim.sub',employee::text,true);
  request := public.employee_shift_request_create(replacement_shift,'REPLACEMENT','Nhờ thay',null,null,peer,null,null);
  perform set_config('request.jwt.claim.sub',manager::text,true);
  conflict := public.phase3_work_schedule_create(peer,branch,day_shift,day+2);
  perform set_config('request.jwt.claim.sub',peer::text,true);
  begin
    perform public.employee_request_respond(request,true);
    raise exception 'overlapping replacement was accepted';
  exception when exclusion_violation then
    if sqlerrm <> 'SHIFT_REQUEST_CONFLICT' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.phase3_work_schedule_cancel(conflict,'Giải phóng ca thử nghiệm');
  perform set_config('request.jwt.claim.sub',peer::text,true);
  perform public.employee_request_respond(request,true);
  perform set_config('request.jwt.claim.sub',manager::text,true);
  conflict := public.phase3_work_schedule_create(peer,branch,day_shift,day+2);
  begin
    perform public.employee_request_decide(request,true);
    raise exception 'overlapping replacement succeeded';
  exception when exclusion_violation then null;
  end;
  if not exists (select from public.work_schedules where id = replacement_shift and status = 'SCHEDULED')
    or not exists (select from public.employee_requests where id = request and status = 'PENDING')
    then raise exception 'overlap left partial changes'; end if;
  perform public.phase3_work_schedule_cancel(conflict,'Giải phóng ca thử nghiệm');
  perform public.employee_request_decide(request,true);
  if not exists (select from public.work_schedules where assignment_request_id = request and employee_id = peer and status = 'SCHEDULED')
    then raise exception 'replacement was not assigned'; end if;

  perform set_config('request.jwt.claim.sub',employee::text,true);
  request := public.employee_shift_request_create(reschedule_shift,'RESCHEDULE','Xoay ca',null,null,null,null,evening_shift);
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.employee_request_decide(request,true);
  if not exists (select from public.work_schedules where id = reschedule_shift and shift_id = evening_shift
      and assignment_request_id = request and work_date = day+3) then raise exception 'same-day rescheduling failed'; end if;

  for item in select * from (values
    ('LATE',((day+4)+time '08:30') at time zone 'Asia/Ho_Chi_Minh',null::timestamptz),
    ('EARLY',null::timestamptz,((day+4)+time '13:00') at time zone 'Asia/Ho_Chi_Minh'),
    ('TEMPORARY_LEAVE',((day+4)+time '11:00') at time zone 'Asia/Ho_Chi_Minh',
      ((day+4)+time '11:30') at time zone 'Asia/Ho_Chi_Minh')
  ) v(kind, time_in, time_out) loop
    perform set_config('request.jwt.claim.sub',employee::text,true);
    request := public.employee_shift_request_create(permission_shift,item.kind,'Xin phép',item.time_in,item.time_out,null,null,null);
    perform set_config('request.jwt.claim.sub',manager::text,true);
    perform public.employee_request_decide(request,true);
  end loop;
  perform set_config('request.jwt.claim.sub',employee::text,true);
  request := public.employee_request_create(leave_shift,'LEAVE','Xin nghỉ');
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.employee_request_decide(request,true);
  if not exists (select from public.work_schedules where id = leave_shift and status = 'CANCELLED') then
    raise exception 'approved leave did not cancel the schedule';
  end if;
  perform set_config('request.jwt.claim.sub',employee::text,true);
  if exists (select from jsonb_array_elements(public.employee_shift_request_options(replacement_shift)->'employees') e
      where e->>'id' = peer::text) then raise exception 'busy replacement was offered'; end if;

  insert into storage.objects (bucket_id,name) values ('request-attachments', attachment);
  if exists (select from storage.objects where name = attachment) then raise exception 'unlinked attachment is readable'; end if;
  begin
    insert into storage.objects (bucket_id,name) values ('request-attachments', peer::text || '/test-image');
    raise exception 'upload under another employee succeeded';
  exception when insufficient_privilege then null;
  end;
  request := public.employee_shift_request_create(covered_leave_shift,'LEAVE','Xin nghỉ có người thay',
    null,null,peer,null,null,attachment);
  if not exists (select from storage.objects where name = attachment) then raise exception 'requester cannot read attachment'; end if;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  if exists (select from storage.objects where name = attachment) then raise exception 'attachment leaked to outsider'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  if not exists (select from storage.objects where name = attachment) then raise exception 'manager cannot read attachment'; end if;
  begin
    perform public.employee_request_decide(request,true);
    raise exception 'leave approved before counterpart accepted';
  exception when invalid_parameter_value then
    if sqlerrm <> 'COUNTERPART_REQUIRED' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',peer::text,true);
  if not exists (select from storage.objects where name = attachment) then raise exception 'counterpart cannot read attachment'; end if;
  perform public.employee_request_respond(request,true);
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.employee_request_decide(request,true);
  if not exists (select from public.work_schedules where assignment_request_id = request and employee_id = peer and status = 'SCHEDULED')
    or not exists (select from public.work_schedules where id = covered_leave_shift and status = 'CANCELLED') then
    raise exception 'leave coverage did not update the schedules';
  end if;

  perform set_config('request.jwt.claim.sub',employee::text,true);
  request := public.employee_request_create(past_shift,'ADJUSTMENT','Giờ đúng',past_start + interval '15 minutes',past_end);
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.employee_request_decide(request,true);
  if not exists (select from public.attendance_sessions where schedule_id = past_shift
      and checked_in_at = past_start and checked_out_at = past_end)
    or not exists (select from public.employee_requests where id = request and status = 'APPROVED'
      and proposed_in = past_start + interval '15 minutes' and decided_by = manager)
    or not exists (select from public.shift_tasks where id = task and review_note = 'Đã kiểm tra' and reviewed_by = manager) then
    raise exception 'attendance adjustment or task review was not audited';
  end if;
  reset role;
  insert into public.shifts(id,branch_id,code,name,start_time,end_time)
    values (overlap_shift,branch,'OVER','Trùng giờ','09:00','12:00');
  set local role authenticated;
  cell_schedule := public.phase3_work_schedule_create(employee,branch,day_shift,day+9);
  perform public.phase3_work_schedule_create(peer,branch,overlap_shift,day+9);
  select updated_at into cell_version from public.shifts where id = day_shift;
  select jsonb_build_array(jsonb_build_object('id', id, 'employee_id', employee_id, 'updated_at', updated_at))
    into cell_snapshot from public.work_schedules where id = cell_schedule;

  begin
    perform public.phase3_save_schedule_cell(branch,day_shift,day+9,cell_version,'[]',array[manager],array[]::uuid[]);
    raise exception 'stale cell update succeeded';
  exception when serialization_failure then null;
  end;

  begin
    perform public.phase3_save_schedule_cell(branch,day_shift,day+9,cell_version,cell_snapshot,array[peer],array[cell_schedule]);
    raise exception 'conflicting cell update succeeded';
  exception when exclusion_violation then null;
  end;
  if not exists (select from public.work_schedules where id = cell_schedule and status = 'SCHEDULED') then
    raise exception 'conflicting addition left a partial cancellation';
  end if;

  perform set_config('request.jwt.claim.sub',employee::text,true);
  request := public.employee_request_create(cell_schedule,'LEAVE','Xin nghỉ');
  perform set_config('request.jwt.claim.sub',manager::text,true);
  begin
    perform public.phase3_save_schedule_cell(branch,day_shift,day+9,cell_version,cell_snapshot,array[manager],array[cell_schedule]);
    raise exception 'protected cell update succeeded';
  exception when invalid_parameter_value then
    if sqlerrm <> 'SCHEDULE_CELL_PROTECTED' then raise; end if;
  end;
  perform public.employee_request_decide(request,false);
  perform public.phase3_save_schedule_cell(branch,day_shift,day+9,cell_version,cell_snapshot,array[manager],array[cell_schedule]);
  if not exists (select from public.work_schedules where id = cell_schedule and status = 'CANCELLED')
    or not exists (select from public.work_schedules where branch_id = branch and shift_id = day_shift
      and work_date = day+9 and employee_id = manager and status = 'SCHEDULED')
    or not exists (select from public.employee_requests where id = request and status = 'REJECTED') then
    raise exception 'cell update did not preserve past request and apply confirmed changes';
  end if;
  reset role;
  update public.profiles set role = 'ADMIN' where id = outsider;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  perform public.admin_update_employee_record(employee,'Nhân viên A',null,'FULL_TIME',day-3,true,kitchen);
  perform public.admin_update_employee_record(peer,'Nhân viên B',null,'FULL_TIME',day-3,true,service_department);
  perform set_config('request.jwt.claim.sub',manager::text,true);
  begin
    insert into public.departments(code,name) values ('WF-DENIED','Không được phép');
    raise exception 'manager can create departments';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_update_employee_record(employee,'Nhân viên A',null,'FULL_TIME',day-3,true,service_department);
    raise exception 'manager can change an employee department';
  exception when insufficient_privilege then null;
  end;
  if not exists (select from public.list_employee_directory_departments(department_filter => kitchen) where user_id = employee)
    then raise exception 'department filter cannot find the in-scope employee'; end if;
  night_shift := public.phase3_shift_save_with_departments(branch,null,'NIGHT','Ca đêm',time '22:00',time '04:00',0,array[kitchen]);
  night_schedule := public.phase3_work_schedule_create(employee,branch,night_shift,day+11);
  target_schedule := public.phase3_work_schedule_create(peer,branch,evening_shift,day+12);
  if not exists (select from public.work_schedules where id = night_schedule and department_id_snapshot = kitchen
      and scheduled_end_at - scheduled_start_at = interval '6 hours')
    or not exists (select from public.work_schedules where id = past_shift and department_id_snapshot is null)
    then raise exception 'department snapshot or overnight interval is incorrect'; end if;
  begin
    perform public.phase3_work_schedule_bulk_create(branch,night_shift,
      jsonb_build_array(jsonb_build_object('employee_id',peer,'work_date',day+13)));
    raise exception 'department restriction was bypassed by bulk assignment';
  exception when check_violation then null;
  end;

  perform set_config('request.jwt.claim.sub',employee::text,true);
  if exists (select from jsonb_array_elements(public.employee_shift_request_options(night_schedule)->'employees') option
      where option->>'id' = peer::text)
    or exists (select from jsonb_array_elements(public.employee_shift_request_options(night_schedule)->'exchanges') option
      where option->>'id' = target_schedule::text)
    or exists (select from public.list_employee_directory_departments(department_filter => service_department) where user_id = peer)
    then raise exception 'department scope or request options are incorrect'; end if;
  begin
    perform public.employee_shift_request_create(night_schedule,'REPLACEMENT','Nhờ thay',null,null,peer,null,null);
    raise exception 'ineligible counterpart request succeeded';
  exception when check_violation then
    if sqlerrm <> 'SHIFT_REQUEST_DEPARTMENT_MISMATCH' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub',outsider::text,true);
  perform public.admin_update_employee_record(peer,'Nhân viên B',null,'FULL_TIME',day-3,true,kitchen);
  perform set_config('request.jwt.claim.sub',employee::text,true);
  request := public.employee_shift_request_create(night_schedule,'REPLACEMENT','Nhờ thay',null,null,peer,null,null);
  -- Roll back the temporary transfer so it does not rewrite the fixture's assignment history.
  begin
    perform set_config('request.jwt.claim.sub',outsider::text,true);
    perform public.admin_assign_user_to_branch(peer,other_branch);
    perform set_config('request.jwt.claim.sub',employee::text,true);
    if jsonb_array_length(public.employee_shift_request_options(night_schedule)->'employees') <> 0 then
      raise exception 'counterpart assigned to another branch was offered';
    end if;
    begin
      perform public.employee_shift_request_create(night_schedule,'REPLACEMENT','Nhờ thay',null,null,peer,null,null);
      raise exception 'cross-branch replacement could be submitted';
    exception when invalid_parameter_value then
      if sqlerrm <> 'INVALID_COUNTERPART' then raise; end if;
    end;
    perform set_config('request.jwt.claim.sub',peer::text,true);
    begin
      perform public.employee_request_respond(request,true);
      raise exception 'acceptance ignored a branch transfer';
    exception when invalid_parameter_value then
      if sqlerrm <> 'INVALID_COUNTERPART' then raise; end if;
    end;
    raise sqlstate 'WF001';
  exception when sqlstate 'WF001' then null;
  end;
  perform set_config('request.jwt.claim.sub',peer::text,true);
  perform public.employee_request_respond(request,true);
  begin
    perform set_config('request.jwt.claim.sub',outsider::text,true);
    perform public.admin_assign_user_to_branch(peer,other_branch);
    perform set_config('request.jwt.claim.sub',manager::text,true);
    begin
      perform public.employee_request_decide(request,true);
      raise exception 'approval ignored a branch transfer';
    exception when invalid_parameter_value then
      if sqlerrm <> 'INVALID_COUNTERPART' then raise; end if;
    end;
    raise sqlstate 'WF001';
  exception when sqlstate 'WF001' then null;
  end;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  perform public.admin_update_employee_record(peer,'Nhân viên B',null,'FULL_TIME',day-3,true,service_department);
  perform set_config('request.jwt.claim.sub',manager::text,true);
  begin
    perform public.employee_request_decide(request,true);
    raise exception 'approval ignored changed counterpart eligibility';
  exception when check_violation then
    if sqlerrm <> 'SHIFT_REQUEST_DEPARTMENT_MISMATCH' then raise; end if;
  end;
  if not exists (select from public.work_schedules where id = night_schedule and status = 'SCHEDULED') then
    raise exception 'failed approval cancelled the original schedule'; end if;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  perform public.admin_update_employee_record(peer,'Nhân viên B',null,'FULL_TIME',day-3,true,kitchen);
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.employee_request_decide(request,true);
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  perform public.admin_update_employee_record(peer,'Nhân viên B',null,'FULL_TIME',day-3,true,service_department);
  update public.departments set is_active = false where id = kitchen;
  begin
    delete from public.departments where id = kitchen;
    raise exception 'admin can delete a referenced department';
  exception when insufficient_privilege then null;
  end;
  if not exists (select from public.work_schedules where assignment_request_id = request and department_id_snapshot = kitchen
      and employee_id = peer and status = 'SCHEDULED')
    or not exists (select from public.attendance_sessions where schedule_id = past_shift
      and checked_in_at = past_start and checked_out_at = past_end)
    then raise exception 'historical department or attendance was altered'; end if;
  perform set_config('request.jwt.claim.sub',employee::text,true);
  request := public.employee_supplemental_request_create('OVERTIME',day-1,past_shift,null,'Overtime fixture',
    past_end,past_end+interval '1 hour',null);
  begin
    perform public.employee_request_decide(request,true,'Self approval');
    raise exception 'requester approved own supplemental request';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.employee_supplemental_request_create('UNASSIGNED',day-1,null,branch,'Overlap fixture',
      past_end,past_end+interval '2 hours',null);
    raise exception 'overlapping supplemental request accepted';
  exception when exclusion_violation then null;
  end;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.employee_request_decide(request,true,'Approved overtime');
  if not exists (select from public.employee_requests where id=request and status='APPROVED'
    and decision_note='Approved overtime' and original_in=past_start and original_out=past_end)
    or not exists (select from public.work_schedules where id=past_shift and scheduled_end_at=past_end)
    then raise exception 'overtime changed the source or lost approval metadata'; end if;
  request := public.employee_supplemental_request_create('UNASSIGNED',day-1,null,branch,'Manager fixture',
    past_end+interval '2 hours',past_end+interval '3 hours',null);
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  perform public.employee_request_decide(request,true,'Approved unassigned work');
  if not exists (select from public.employee_requests where id=request and status='APPROVED'
    and schedule_id is null and original_in is null and original_out is null)
    or exists (select from public.attendance_sessions where employee_id=manager)
    then raise exception 'unassigned credit created biometric attendance or was not approved'; end if;
  perform set_config('request.jwt.claim.sub',peer::text,true);
  request := public.employee_supplemental_request_create('CORRECTION',day-2,null,branch,'Unique resolution',
    gap_start-interval '90 minutes',gap_start-interval '45 minutes',null);
  if not exists (select from public.employee_requests where id=request and schedule_id=earlier and schedule_candidates is null)
    then raise exception 'unique schedule was not associated'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.employee_request_decide(request,false,'Fixture reset');
  perform set_config('request.jwt.claim.sub',peer::text,true);
  request := public.employee_supplemental_request_create('CORRECTION',day-2,null,branch,'Ambiguous resolution',
    gap_start,gap_end,null);
  if not exists (select from public.employee_requests where id=request and schedule_id is null and jsonb_array_length(schedule_candidates)=2)
    then raise exception 'ambiguous request did not retain both candidates'; end if;
  begin
    perform public.employee_supplemental_request_create('MISSING_OUT',day-2,null,branch,'No original check-in',null,gap_end,null);
    raise exception 'checkout supplement without a session was accepted';
  exception when invalid_parameter_value then
    if sqlerrm <> 'SUPPLEMENTAL_ORIGINAL_MISSING' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  begin
    perform public.employee_request_decide(request,true,'No candidate');
    raise exception 'ambiguous request was approved without choosing a schedule';
  exception when invalid_parameter_value then
    if sqlerrm <> 'SUPPLEMENTAL_SCHEDULE_REQUIRED' then raise; end if;
  end;
  perform public.employee_request_decide(request,true,'Confirmed later shift',later);
  if not exists (select from public.employee_requests where id=request and schedule_id=later
    and status='APPROVED' and schedule_candidates is null and decision_note='Confirmed later shift')
    then raise exception 'reviewer did not bind selected schedule atomically'; end if;
  perform set_config('request.jwt.claim.sub',peer::text,true);
  request := public.employee_supplemental_request_create('OVERTIME',day-3,null,branch,'No schedule',
    gap_start-interval '1 day',gap_end-interval '1 day',null);
  if exists (select from public.employee_requests where id=request and status='APPROVED')
    then raise exception 'pending scheduleless request appeared in approved credits'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.employee_request_decide(request,true,'Authorized overtime');
  if not exists (select from public.employee_requests where id=request and status='APPROVED'
    and schedule_id is null and supplemental_type='OVERTIME' and branch_id=branch and decided_by=manager)
    then raise exception 'scheduleless overtime lost its request type'; end if;
  begin
    perform public.employee_request_decide(request,true,'Repeated approval');
    raise exception 'approval retry succeeded';
  exception when serialization_failure then
    if sqlerrm <> 'REQUEST_ALREADY_DECIDED' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',peer::text,true);
  if not exists (select from public.employee_requests where id=request and status='APPROVED'
    and schedule_id is null and employee_id=peer and work_date=day-3 and decision_note='Authorized overtime')
    then raise exception 'approved scheduleless credit was unavailable to the requester'; end if;
  perform set_config('request.jwt.claim.sub',employee::text,true);
  if exists (select from public.employee_requests where id=request)
    then raise exception 'approved scheduleless credit leaked to another employee'; end if;
  reset role;
end;
$$;

rollback;
