begin;

-- Reuse the same eligibility checks for the picker and all three write steps.
create function private.shift_pair_error(s public.work_schedules, counterpart uuid, other public.work_schedules)
returns text language plpgsql stable set search_path = pg_catalog as $$
declare
  requester_department uuid;
  counterpart_department uuid;
begin
  if counterpart is null or counterpart = s.employee_id
    or (other.id is not null and (other.branch_id,other.employee_id) is distinct from (s.branch_id,counterpart))
    or not private.employee_shift_eligible(s.employee_id,s.branch_id)
    or not private.employee_shift_eligible(counterpart,s.branch_id) then
    return 'INVALID_COUNTERPART';
  end if;

  select department_id into requester_department from public.employees where user_id = s.employee_id;
  select department_id into counterpart_department from public.employees where user_id = counterpart;
  if requester_department is null or counterpart_department is null then return 'SHIFT_REQUEST_DEPARTMENT_REQUIRED'; end if;
  if requester_department <> counterpart_department then return 'SHIFT_REQUEST_DEPARTMENT_MISMATCH'; end if;
  if not private.shift_department_eligible(s.employee_id,s.shift_id)
    or not private.shift_department_eligible(counterpart,s.shift_id)
    or (other.id is not null and (
      not private.shift_department_eligible(s.employee_id,other.shift_id)
      or not private.shift_department_eligible(counterpart,other.shift_id))) then
    return 'SHIFT_DEPARTMENT_INELIGIBLE';
  end if;

  -- For an exchange, the two outgoing assignments are removed together.
  if exists (select from public.work_schedules busy where busy.status = 'SCHEDULED' and (
    (busy.employee_id = counterpart and busy.id is distinct from other.id
      and busy.scheduled_start_at < s.scheduled_end_at and busy.scheduled_end_at > s.scheduled_start_at)
    or (other.id is not null and busy.employee_id = s.employee_id and busy.id <> s.id
      and busy.scheduled_start_at < other.scheduled_end_at and busy.scheduled_end_at > other.scheduled_start_at))) then
    return 'SHIFT_REQUEST_CONFLICT';
  end if;
  return null;
end;
$$;

create function private.validate_shift_pair(s public.work_schedules, counterpart uuid, other public.work_schedules)
returns void language plpgsql set search_path = pg_catalog as $$
declare eligibility_error text;
begin
  -- Scheduling locks already protect employee assignments, shifts and competing schedule writes.
  perform 1 from public.departments where id in (
    select department_id from public.employees where user_id in (s.employee_id,counterpart)
  ) order by id for share;
  eligibility_error := private.shift_pair_error(s,counterpart,other);
  if eligibility_error is not null then
    raise exception '%', eligibility_error using errcode = case eligibility_error
      when 'SHIFT_REQUEST_CONFLICT' then '23P01'
      when 'INVALID_COUNTERPART' then '22023'
      else '23514'
    end;
  end if;
end;
$$;

revoke all on function private.shift_pair_error(public.work_schedules,uuid,public.work_schedules),
  private.validate_shift_pair(public.work_schedules,uuid,public.work_schedules)
  from public, anon, authenticated, service_role;

create or replace function public.employee_shift_request_options(p_schedule uuid)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  s public.work_schedules%rowtype;
  requester_department uuid;
begin
  select * into s from public.work_schedules where id = p_schedule and employee_id = auth.uid();
  if not found or not private.employee_shift_eligible(s.employee_id, s.branch_id) then
    raise exception 'REQUEST_FORBIDDEN' using errcode = '42501';
  end if;
  select department_id into requester_department from public.employees where user_id = s.employee_id;
  return jsonb_build_object(
    'departmentAssigned', requester_department is not null,
    'employees', coalesce((select jsonb_agg(jsonb_build_object('id', e.user_id, 'label', coalesce(nullif(p.full_name,''),e.employee_code))
      order by p.full_name, e.employee_code) from public.employees e join public.profiles p on p.id = e.user_id
      where e.user_id <> s.employee_id and e.department_id = requester_department
        and private.shift_pair_error(s,e.user_id,null) is null), '[]'::jsonb),
    'leaveEmployees', coalesce((select jsonb_agg(jsonb_build_object('id', e.user_id, 'label', coalesce(nullif(p.full_name,''),e.employee_code))
      order by p.full_name, e.employee_code) from public.employees e join public.profiles p on p.id = e.user_id
      where e.user_id <> s.employee_id and private.employee_shift_eligible(e.user_id,s.branch_id)
        and private.shift_department_eligible(e.user_id,s.shift_id)
        and not exists (select from public.work_schedules busy where busy.employee_id = e.user_id
          and busy.status = 'SCHEDULED' and busy.scheduled_start_at < s.scheduled_end_at
          and busy.scheduled_end_at > s.scheduled_start_at)), '[]'::jsonb),
    'exchanges', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'label',
      concat_ws(' · ', coalesce(nullif(p.full_name,''),e.employee_code), w.work_date, w.shift_name_snapshot,
        to_char(w.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh','HH24:MI') || '–' ||
        to_char(w.scheduled_end_at at time zone 'Asia/Ho_Chi_Minh','HH24:MI')),
      'date', w.work_date, 'shiftId', w.shift_id,
      'shiftLabel', w.shift_name_snapshot || ' · ' ||
        to_char(w.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh','HH24:MI') || '–' ||
        to_char(w.scheduled_end_at at time zone 'Asia/Ho_Chi_Minh','HH24:MI'),
      'employeeLabel', coalesce(nullif(p.full_name,''),e.employee_code))
        order by w.scheduled_start_at,w.id)
      from public.work_schedules w join public.profiles p on p.id = w.employee_id
      join public.employees e on e.user_id = w.employee_id
      where w.employee_id <> s.employee_id and e.department_id = requester_department
        and w.branch_id = s.branch_id and w.status = 'SCHEDULED'
        and w.scheduled_start_at > now() and w.work_date between s.work_date - 7 and s.work_date + 7
        and private.shift_pair_error(s,w.employee_id,w) is null), '[]'::jsonb),
    'shifts', coalesce((select jsonb_agg(jsonb_build_object('id',t.id, 'label',
      t.name || ' · ' || to_char(t.start_time,'HH24:MI') || '–' || to_char(t.end_time,'HH24:MI')) order by t.start_time,t.id)
      from public.shifts t where t.branch_id = s.branch_id and t.id <> s.shift_id and t.is_active
        and private.shift_department_eligible(s.employee_id,t.id)
        and (s.work_date + t.start_time) at time zone 'Asia/Ho_Chi_Minh' > now()
        and not exists (select from public.work_schedules busy where busy.employee_id = s.employee_id
          and busy.status = 'SCHEDULED' and busy.id <> s.id
          and busy.scheduled_end_at > ((s.work_date + t.start_time) at time zone 'Asia/Ho_Chi_Minh')
          and busy.scheduled_start_at < (((s.work_date + case when t.end_time < t.start_time then 1 else 0 end)
            + t.end_time) at time zone 'Asia/Ho_Chi_Minh'))), '[]'::jsonb));
end;
$$;

create or replace function public.employee_shift_request_create(p_schedule uuid, p_kind text, p_reason text,
  p_in timestamptz, p_out timestamptz, p_counterpart uuid, p_counterpart_schedule uuid, p_shift uuid)
returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid();
  s public.work_schedules%rowtype;
  other public.work_schedules%rowtype;
  template public.shifts%rowtype;
  request_id uuid;
begin
  if p_kind is null or (p_kind = 'EXCHANGE') <> (p_counterpart_schedule is not null)
    or (p_kind = 'REPLACEMENT' and p_counterpart is null)
    or (p_kind not in ('LEAVE','REPLACEMENT') and p_counterpart is not null)
    or (p_kind = 'RESCHEDULE') <> (p_shift is not null) then
    raise exception 'REQUEST_WINDOW' using errcode = '22023';
  end if;
  -- Branch and employee identity are rechecked after taking the standard scheduling locks.
  select * into s from public.work_schedules where id = p_schedule and employee_id = actor;
  if not found then raise exception 'REQUEST_FORBIDDEN' using errcode = '42501'; end if;
  if p_kind = 'EXCHANGE' then
    select * into other from public.work_schedules where id = p_counterpart_schedule and branch_id = s.branch_id;
    p_counterpart := other.employee_id;
  end if;
  perform public.phase3_lock_mutation(array[actor,p_counterpart], array[s.branch_id]);
  perform 1 from public.work_schedules where id in (p_schedule,p_counterpart_schedule) order by id for update;
  select * into s from public.work_schedules where id = p_schedule and employee_id = actor and branch_id = s.branch_id;
  if not found or not private.employee_shift_eligible(actor, s.branch_id) then
    raise exception 'REQUEST_FORBIDDEN' using errcode = '42501';
  end if;
  perform private.employee_request_validate_window(s, p_kind, p_in, p_out, clock_timestamp());
  if exists (select from public.employee_requests r where r.schedule_id = s.id and r.kind = 'LEAVE' and r.status = 'APPROVED') then
    raise exception 'SCHEDULE_CHANGED' using errcode = '22023';
  end if;
  if (p_kind = 'EXCHANGE' and p_counterpart is null) or (p_kind = 'LEAVE' and p_counterpart is not null
    and (p_counterpart = actor or not private.employee_shift_eligible(p_counterpart,s.branch_id))) then
    raise exception 'INVALID_COUNTERPART' using errcode = '22023';
  end if;
  if p_kind = 'LEAVE' and p_counterpart is not null and not private.shift_department_eligible(p_counterpart,s.shift_id) then
    raise exception 'SHIFT_DEPARTMENT_INELIGIBLE' using errcode = '23514';
  end if;
  if p_kind = 'EXCHANGE' then
    select * into other from public.work_schedules where id = p_counterpart_schedule
      and branch_id = s.branch_id and employee_id = p_counterpart
      and work_date between s.work_date - 7 and s.work_date + 7;
    perform private.employee_request_validate_window(other, p_kind, null, null, clock_timestamp());
  elsif p_kind = 'RESCHEDULE' then
    select t.* into template from public.shifts t where t.id = p_shift and t.id <> s.shift_id
      and t.branch_id = s.branch_id and t.is_active
      and (s.work_date + t.start_time) at time zone 'Asia/Ho_Chi_Minh' > clock_timestamp() for share;
    if not found then raise exception 'REQUEST_WINDOW' using errcode = '22023'; end if;
    if not private.shift_department_eligible(actor,template.id) then
      raise exception 'SHIFT_DEPARTMENT_INELIGIBLE' using errcode = '23514';
    end if;
  end if;
  if p_kind in ('EXCHANGE','REPLACEMENT') then
    perform private.validate_shift_pair(s,p_counterpart,other);
  end if;
  insert into public.employee_requests(schedule_id,employee_id,branch_id,kind,reason,proposed_in,proposed_out,
    counterpart_id,counterpart_schedule_id,proposed_shift_id,schedule_version,counterpart_version,proposed_shift_version,
    schedule_label,counterpart_label,proposed_shift_label,requester_name,counterpart_name)
  values (s.id,actor,s.branch_id,p_kind,btrim(p_reason),p_in,p_out,p_counterpart,p_counterpart_schedule,p_shift,s.updated_at,
    other.updated_at,template.updated_at,
    s.shift_name_snapshot || ' · ' || to_char(s.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI')
      || ' → ' || to_char(s.scheduled_end_at at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI'),
    case when other.id is not null then
      other.shift_name_snapshot || ' · ' || to_char(other.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI')
        || ' → ' || to_char(other.scheduled_end_at at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI')
    end,
    case when template.id is not null then template.name || ' · ' || to_char(template.start_time,'HH24:MI')
      || '–' || to_char(template.end_time,'HH24:MI') end,
    (select coalesce(nullif(p.full_name,''),e.employee_code) from public.profiles p join public.employees e on e.user_id=p.id where p.id=actor),
    (select coalesce(nullif(p.full_name,''),e.employee_code) from public.profiles p join public.employees e on e.user_id=p.id where p.id=p_counterpart))
  returning id into request_id;
  return request_id;
end;
$$;

create or replace function public.employee_request_respond(p_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare
  r public.employee_requests%rowtype;
  s public.work_schedules%rowtype;
  other public.work_schedules%rowtype;
  validate_pair boolean;
begin
  select * into r from public.employee_requests where id = p_id and counterpart_id = auth.uid();
  if not found or p_accept is null then
    raise exception 'REQUEST_FORBIDDEN' using errcode = '42501';
  end if;
  validate_pair := p_accept and r.kind in ('EXCHANGE','REPLACEMENT');
  if validate_pair then
    -- Match approval's lock order.
    perform public.phase3_lock_mutation(array[r.employee_id,r.counterpart_id],array[r.branch_id]);
    perform 1 from public.work_schedules where id in (r.schedule_id,r.counterpart_schedule_id) order by id for update;
  end if;
  select * into r from public.employee_requests where id = p_id and counterpart_id = auth.uid() for update;
  if not found or (not validate_pair and not private.employee_shift_eligible(auth.uid(),r.branch_id)) then
    raise exception 'REQUEST_FORBIDDEN' using errcode = '42501';
  end if;
  if r.status <> 'PENDING' or r.counterpart_accepted is not null then
    raise exception 'REQUEST_ALREADY_DECIDED' using errcode = '40001';
  end if;
  if p_accept and not exists (select from public.work_schedules w where w.id = r.schedule_id
    and w.status = 'SCHEDULED' and w.updated_at = r.schedule_version and w.scheduled_start_at > clock_timestamp()) then
    raise exception 'SCHEDULE_CHANGED' using errcode = '22023';
  end if;
  if p_accept and r.counterpart_schedule_id is not null and not exists (select from public.work_schedules w
    where w.id = r.counterpart_schedule_id and w.status = 'SCHEDULED' and w.updated_at = r.counterpart_version
      and w.scheduled_start_at > clock_timestamp()) then
    raise exception 'SCHEDULE_CHANGED' using errcode = '22023';
  end if;
  if validate_pair then
    select * into s from public.work_schedules where id = r.schedule_id;
    select * into other from public.work_schedules where id = r.counterpart_schedule_id;
    perform private.validate_shift_pair(s,r.counterpart_id,other);
  end if;
  update public.employee_requests set counterpart_accepted = p_accept, counterpart_responded_at = clock_timestamp(),
    status = case when p_accept then 'PENDING' else 'REJECTED' end,
    decided_by = case when not p_accept then auth.uid() end,
    decided_at = case when not p_accept then clock_timestamp() end
    where id = r.id;
end;
$$;

create or replace function private.employee_request_decide(p_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid();
  r public.employee_requests%rowtype;
  s public.work_schedules%rowtype;
  other public.work_schedules%rowtype;
  new_schedule uuid;
  swapped_schedule uuid;
  decision_at timestamptz;
begin
  select * into r from public.employee_requests where id = p_id;
  if not found or actor is null or p_approve is null or actor in (r.employee_id,coalesce(r.counterpart_id,r.employee_id))
    or not public.phase3_can_manage_branch(r.branch_id) then raise exception 'REQUEST_FORBIDDEN' using errcode = '42501'; end if;
  if p_approve then
    perform public.phase3_lock_mutation(array[r.employee_id,r.counterpart_id],array[r.branch_id]);
    perform 1 from public.work_schedules where id in (r.schedule_id,r.counterpart_schedule_id) order by id for update;
  end if;
  select * into strict r from public.employee_requests where id = p_id for update;
  if not public.phase3_can_manage_branch(r.branch_id) then raise exception 'REQUEST_FORBIDDEN' using errcode = '42501'; end if;
  if r.status <> 'PENDING' then raise exception 'REQUEST_ALREADY_DECIDED' using errcode = '40001'; end if;
  decision_at := clock_timestamp();
  if p_approve then
    if r.counterpart_id is not null and r.counterpart_accepted is distinct from true then
      raise exception 'COUNTERPART_REQUIRED' using errcode = '22023';
    end if;
    select * into strict s from public.work_schedules where id = r.schedule_id;
    if (r.schedule_version is not null and s.updated_at <> r.schedule_version)
      or (r.kind not in ('EXCHANGE','REPLACEMENT') and not private.employee_shift_eligible(r.employee_id,r.branch_id))
      or exists (select from public.employee_requests a where a.status = 'APPROVED' and a.kind = 'LEAVE'
        and a.schedule_id in (r.schedule_id,r.counterpart_schedule_id))
      then raise exception 'SCHEDULE_CHANGED' using errcode = '22023'; end if;
    perform private.employee_request_validate_window(s,r.kind,r.proposed_in,r.proposed_out,decision_at,true);

    if r.kind = 'LEAVE' and r.counterpart_id is null then
      perform public.phase3_work_schedule_cancel(s.id,'Nghỉ ca theo yêu cầu đã duyệt');
    elsif r.kind = 'RESCHEDULE' then
      perform 1 from public.shifts where id = r.proposed_shift_id and updated_at = r.proposed_shift_version for share;
      if not found then raise exception 'SCHEDULE_CHANGED' using errcode = '22023'; end if;
      perform public.phase3_work_schedule_update(s.id,s.employee_id,s.branch_id,r.proposed_shift_id,s.work_date,s.note);
      update public.work_schedules set assignment_request_id = r.id where id = s.id;
    elsif r.kind in ('EXCHANGE','REPLACEMENT','LEAVE') then
      if r.kind = 'LEAVE' and not private.employee_shift_eligible(r.counterpart_id,r.branch_id) then
        raise exception 'INVALID_COUNTERPART' using errcode = '22023';
      end if;
      if r.kind = 'EXCHANGE' then
        select * into strict other from public.work_schedules where id = r.counterpart_schedule_id;
        if other.updated_at is distinct from r.counterpart_version then raise exception 'SCHEDULE_CHANGED' using errcode = '22023'; end if;
        perform private.employee_request_validate_window(other,r.kind,null,null,decision_at,true);
      end if;
      if r.kind in ('EXCHANGE','REPLACEMENT') then
        perform private.validate_shift_pair(s,r.counterpart_id,other);
      end if;
      if r.kind = 'EXCHANGE' then
        perform public.phase3_work_schedule_cancel(other.id,'Đổi ca theo yêu cầu đã duyệt');
      end if;
      perform public.phase3_work_schedule_cancel(s.id, case when r.kind = 'LEAVE'
        then 'Nghỉ ca theo yêu cầu đã duyệt' else 'Chuyển ca theo yêu cầu đã duyệt' end);
      -- The existing exclusion constraint validates both insertions in this transaction.
      insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
        shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot,note,assignment_request_id)
      values (r.counterpart_id,s.branch_id,s.shift_id,s.work_date,s.scheduled_start_at,s.scheduled_end_at,
        s.shift_code_snapshot,s.shift_name_snapshot,s.break_minutes_snapshot,s.note,r.id) returning id into new_schedule;
      update public.shift_tasks set schedule_id = new_schedule where schedule_id = s.id;
      if r.kind = 'EXCHANGE' then
        insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
          shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot,note,assignment_request_id)
        values (r.employee_id,other.branch_id,other.shift_id,other.work_date,other.scheduled_start_at,other.scheduled_end_at,
          other.shift_code_snapshot,other.shift_name_snapshot,other.break_minutes_snapshot,other.note,r.id) returning id into swapped_schedule;
        update public.shift_tasks set schedule_id = swapped_schedule where schedule_id = other.id;
      end if;
    end if;
  end if;
  update public.employee_requests set status = case when p_approve then 'APPROVED' else 'REJECTED' end,
    decided_at = decision_at, decided_by = actor where id = r.id;
end;
$$;

commit;
