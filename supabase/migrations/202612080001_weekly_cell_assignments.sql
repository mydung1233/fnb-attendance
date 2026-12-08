begin;

create function public.phase3_save_schedule_cell(
  p_branch uuid, p_shift uuid, p_date date, p_shift_version timestamptz,
  p_expected jsonb, p_add uuid[], p_remove uuid[]
) returns void language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  cell jsonb;
  expected jsonb;
  schedule_id uuid;
  employee_ids uuid[];
  current_shift public.shifts%rowtype;
begin
  if not public.phase3_can_manage_branch(p_branch) then
    raise exception 'Branch scheduling permission required' using errcode = '42501';
  end if;
  if p_date is null or not isfinite(p_date) or jsonb_typeof(p_expected) is distinct from 'array'
    or p_add is null or p_remove is null or array_position(p_add, null) is not null
    or array_position(p_remove, null) is not null or cardinality(p_add) + cardinality(p_remove) not between 1 and 200 then
    raise exception 'Invalid assignment changes' using errcode = '22023';
  end if;

  select array_agg(employee_id) into employee_ids
    from jsonb_to_recordset(p_expected) as e(employee_id uuid);
  perform public.phase3_lock_mutation(coalesce(employee_ids, array[]::uuid[]) || p_add, array[p_branch]);
  if not public.phase3_can_manage_branch(p_branch) then
    raise exception 'Branch scheduling permission required' using errcode = '42501';
  end if;

  select * into current_shift from public.shifts where id = p_shift and branch_id = p_branch for share;
  if not found or not current_shift.is_active or current_shift.updated_at is distinct from p_shift_version then
    raise exception 'Schedule template changed' using errcode = '40001';
  end if;
  if ((p_date + current_shift.start_time) at time zone 'Asia/Ho_Chi_Minh') <= clock_timestamp() then
    raise exception 'Schedule must start in the future' using errcode = '22023';
  end if;

  perform 1 from public.work_schedules
    where branch_id = p_branch and shift_id = p_shift and work_date = p_date and status = 'SCHEDULED'
    order by id for update;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'employee_id', employee_id, 'updated_at', updated_at) order by id), '[]')
    into cell from public.work_schedules
    where branch_id = p_branch and shift_id = p_shift and work_date = p_date and status = 'SCHEDULED';
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'employee_id', employee_id, 'updated_at', updated_at) order by id), '[]')
    into expected from jsonb_to_recordset(p_expected) as a(id uuid, employee_id uuid, updated_at timestamptz);
  if cell is distinct from expected then
    raise exception 'Schedule cell changed' using errcode = '40001';
  end if;
  if exists (select from unnest(p_remove) as target(id) where not exists (
      select from jsonb_to_recordset(cell) as a(id uuid) where a.id = target.id))
    or exists (select from jsonb_to_recordset(cell) as a(employee_id uuid) where a.employee_id = any(p_add)) then
    raise exception 'Invalid assignment changes' using errcode = '22023';
  end if;
  if exists (select from public.work_schedules w where w.id = any(p_remove) and (
      w.assignment_request_id is not null
      or exists (select from public.attendance_sessions s where s.schedule_id = w.id)
      or exists (select from public.shift_tasks t where t.schedule_id = w.id)
      or exists (select from public.employee_requests r where r.status in ('PENDING','APPROVED')
        and w.id in (r.schedule_id, r.counterpart_schedule_id)))) then
    raise exception 'SCHEDULE_CELL_PROTECTED' using errcode = '22023';
  end if;

  for schedule_id in select distinct id from unnest(p_remove) as ids(id) order by id loop
    perform public.phase3_work_schedule_cancel(schedule_id, 'Bỏ phân ca từ lịch làm việc tuần');
  end loop;
  if cardinality(p_add) > 0 then
    perform public.phase3_work_schedule_bulk_create(p_branch, p_shift,
      (select jsonb_agg(jsonb_build_object('employee_id', id, 'work_date', p_date)) from unnest(p_add) as ids(id)));
  end if;
end;
$$;

revoke all on function public.phase3_save_schedule_cell(uuid,uuid,date,timestamptz,jsonb,uuid[],uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.phase3_save_schedule_cell(uuid,uuid,date,timestamptz,jsonb,uuid[],uuid[]) to authenticated;
commit;
