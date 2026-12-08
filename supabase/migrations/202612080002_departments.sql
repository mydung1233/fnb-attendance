begin;

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9_-]{2,32}$'),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  description text check (char_length(description) <= 500),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.departments enable row level security;
revoke all on public.departments from public, anon, authenticated;
grant select on public.departments to authenticated;
grant insert (code,name,description,is_active), update (code,name,description,is_active) on public.departments to authenticated;
create policy department_catalogue on public.departments for select to authenticated using (true);
create policy department_create on public.departments for insert to authenticated with check (public.has_role('ADMIN'));
create policy department_edit on public.departments for update to authenticated
  using (public.has_role('ADMIN')) with check (public.has_role('ADMIN'));
create trigger departments_set_updated_at before update on public.departments
  for each row execute function public.set_updated_at();

alter table public.employees add column department_id uuid references public.departments(id) on delete restrict;
alter table public.work_schedules add column department_id_snapshot uuid references public.departments(id) on delete restrict;

create table public.shift_departments (
  shift_id uuid not null references public.shifts(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete restrict,
  primary key (shift_id, department_id)
);
alter table public.shift_departments enable row level security;
revoke all on public.shift_departments from public, anon, authenticated;
grant select on public.shift_departments to authenticated;
create policy shift_department_read on public.shift_departments for select to authenticated using (
  exists (select from public.shifts s where s.id = shift_id));

create function private.employee_department_active() returns trigger language plpgsql
  security definer set search_path = pg_catalog as $$
begin
  if tg_op = 'UPDATE' and new.department_id is not distinct from old.department_id then return new; end if;
  if new.department_id is not null then
    perform 1 from public.departments where id = new.department_id and is_active for share;
    if not found then raise exception 'DEPARTMENT_INACTIVE' using errcode = '23514'; end if;
  end if;
  return new;
end; $$;
create trigger employee_department_active before insert or update of department_id on public.employees
  for each row execute function private.employee_department_active();

create function public.list_employee_directory_departments(
  search_text text default null, branch_filter uuid default null, role_filter public.app_role default null,
  employment_type_filter public.employment_type default null, active_filter boolean default null,
  user_filter uuid default null, department_filter uuid default null, unassigned_filter boolean default false
) returns table (
  user_id uuid, email text, full_name text, role public.app_role, employee_code text, phone text,
  employment_type public.employment_type, start_date date, is_active boolean, branch_id uuid,
  branch_code text, branch_name text, department_id uuid, department_name text
) language sql stable security definer set search_path = pg_catalog as $$
  select visible.*, e.department_id, d.name
  from public.list_employee_directory(search_text,branch_filter,role_filter,employment_type_filter,active_filter,user_filter) visible
  join public.employees e on e.user_id = visible.user_id
  left join public.departments d on d.id = e.department_id
  where (department_filter is null or e.department_id = department_filter)
    and (not unassigned_filter or e.department_id is null)
$$;

create function public.admin_update_employee_record(
  requested_user_id uuid, requested_full_name text, requested_phone text,
  requested_employment_type public.employment_type, requested_start_date date,
  requested_is_active boolean, requested_department_id uuid
) returns void language plpgsql security definer set search_path = pg_catalog as $$
begin
  perform public.admin_update_employee_record(requested_user_id,requested_full_name,requested_phone,
    requested_employment_type,requested_start_date,requested_is_active);
  update public.employees set department_id = requested_department_id where user_id = requested_user_id;
end; $$;

create function public.admin_create_employee_record(
  requested_caller_id uuid, requested_user_id uuid, requested_full_name text,
  requested_role public.app_role, requested_employee_code text, requested_phone text,
  requested_employment_type public.employment_type, requested_start_date date,
  requested_branch_id uuid, requested_department_id uuid
) returns void language plpgsql security definer set search_path = pg_catalog as $$
begin
  perform public.admin_create_employee_record(requested_caller_id,requested_user_id,requested_full_name,
    requested_role,requested_employee_code,requested_phone,requested_employment_type,requested_start_date,requested_branch_id);
  update public.employees set department_id = requested_department_id where user_id = requested_user_id;
end; $$;

-- Keep authorized shift writes and department restrictions in the same transaction.
create function public.phase3_shift_save_with_departments(
  p_branch uuid, p_shift uuid, p_code text, p_name text, p_start time, p_end time, p_break integer, p_departments uuid[]
) returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare saved uuid;
begin
  if p_shift is null then
    saved := public.phase3_shift_create(p_branch,p_code,p_name,p_start,p_end,p_break);
  else
    perform public.phase3_shift_update(p_shift,p_code,p_name,p_start,p_end,p_break);
    saved := p_shift;
  end if;
  if p_departments is null or array_position(p_departments,null) is not null then
    raise exception 'Invalid shift departments' using errcode = '22023';
  end if;
  perform 1 from public.departments where id = any(p_departments) order by id for share;
  if exists (select from unnest(p_departments) as chosen(id)
    where not exists (select from public.departments d where d.id = chosen.id and d.is_active)
      and not exists (select from public.shift_departments sd where sd.shift_id = saved and sd.department_id = chosen.id)) then
    raise exception 'DEPARTMENT_INACTIVE' using errcode = '23514';
  end if;
  delete from public.shift_departments where shift_id = saved and not (department_id = any(p_departments));
  insert into public.shift_departments(shift_id,department_id)
    select saved,id from unnest(p_departments) as chosen(id) on conflict do nothing;
  return saved;
end; $$;

create function private.shift_department_eligible(p_employee uuid, p_shift uuid)
returns boolean language sql stable set search_path = pg_catalog as $$
  select not exists (select from public.shift_departments where shift_id = p_shift)
    or exists (select from public.shift_departments sd
      join public.departments d on d.id = sd.department_id and d.is_active
      join public.employees e on e.department_id = d.id
      where sd.shift_id = p_shift and e.user_id = p_employee)
$$;

-- Covers legacy scheduling RPCs, weekly bulk operations, reschedules and both sides of approved exchanges.
-- Existing schedules are never rewritten by a catalogue or employee change.
create function private.capture_schedule_department() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare current_department uuid;
begin
  if tg_op = 'UPDATE' and (new.employee_id,new.shift_id,new.branch_id,new.work_date)
    is not distinct from (old.employee_id,old.shift_id,old.branch_id,old.work_date) then
    new.department_id_snapshot := old.department_id_snapshot;
    return new;
  end if;
  select department_id into current_department from public.employees where user_id = new.employee_id for share;
  perform 1 from public.departments where id = current_department for share;
  if not private.shift_department_eligible(new.employee_id,new.shift_id) then
    raise exception 'SHIFT_DEPARTMENT_INELIGIBLE' using errcode = '23514';
  end if;
  new.department_id_snapshot := current_department;
  return new;
end; $$;
create trigger work_schedule_department before insert or update of employee_id,shift_id,branch_id,work_date,department_id_snapshot
  on public.work_schedules for each row execute function private.capture_schedule_department();

create or replace function public.employee_shift_request_options(p_schedule uuid)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare s public.work_schedules%rowtype;
begin
  select * into s from public.work_schedules where id = p_schedule and employee_id = auth.uid();
  if not found or not private.employee_shift_eligible(s.employee_id, s.branch_id) then
    raise exception 'REQUEST_FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'employees', coalesce((select jsonb_agg(jsonb_build_object('id', e.user_id, 'label', coalesce(nullif(p.full_name,''),e.employee_code))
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
      where w.employee_id <> s.employee_id and w.branch_id = s.branch_id and w.status = 'SCHEDULED'
        and w.scheduled_start_at > now() and w.work_date between s.work_date - 7 and s.work_date + 7
        and private.employee_shift_eligible(w.employee_id,w.branch_id)
        and private.shift_department_eligible(w.employee_id,s.shift_id)
        and private.shift_department_eligible(s.employee_id,w.shift_id)
        and not exists (select from public.work_schedules busy where busy.status = 'SCHEDULED' and (
          (busy.employee_id = s.employee_id and busy.id <> s.id
            and busy.scheduled_start_at < w.scheduled_end_at and busy.scheduled_end_at > w.scheduled_start_at)
          or (busy.employee_id = w.employee_id and busy.id <> w.id
            and busy.scheduled_start_at < s.scheduled_end_at and busy.scheduled_end_at > s.scheduled_start_at)))), '[]'::jsonb),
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
  if (p_kind = 'EXCHANGE' or p_counterpart is not null) and
    (p_counterpart is not distinct from actor or not private.employee_shift_eligible(p_counterpart,s.branch_id)) then
    raise exception 'INVALID_COUNTERPART' using errcode = '22023';
  end if;
  if p_counterpart is not null and not private.shift_department_eligible(p_counterpart,s.shift_id) then
    raise exception 'SHIFT_DEPARTMENT_INELIGIBLE' using errcode = '23514';
  end if;
  if p_kind = 'EXCHANGE' then
    select * into other from public.work_schedules where id = p_counterpart_schedule
      and branch_id = s.branch_id and employee_id = p_counterpart
      and work_date between s.work_date - 7 and s.work_date + 7;
    perform private.employee_request_validate_window(other, p_kind, null, null, clock_timestamp());
    if not private.shift_department_eligible(actor,other.shift_id) then
      raise exception 'SHIFT_DEPARTMENT_INELIGIBLE' using errcode = '23514';
    end if;
  elsif p_kind = 'RESCHEDULE' then
    select t.* into template from public.shifts t where t.id = p_shift and t.id <> s.shift_id
      and t.branch_id = s.branch_id and t.is_active
      and (s.work_date + t.start_time) at time zone 'Asia/Ho_Chi_Minh' > clock_timestamp() for share;
    if not found then raise exception 'REQUEST_WINDOW' using errcode = '22023'; end if;
    if not private.shift_department_eligible(actor,template.id) then
      raise exception 'SHIFT_DEPARTMENT_INELIGIBLE' using errcode = '23514';
    end if;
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

revoke all on function private.employee_department_active(), private.shift_department_eligible(uuid,uuid),
  private.capture_schedule_department() from public, anon, authenticated, service_role;
revoke all on function public.list_employee_directory_departments(text,uuid,public.app_role,public.employment_type,boolean,uuid,uuid,boolean),
  public.admin_update_employee_record(uuid,text,text,public.employment_type,date,boolean,uuid),
  public.phase3_shift_save_with_departments(uuid,uuid,text,text,time,time,integer,uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.list_employee_directory_departments(text,uuid,public.app_role,public.employment_type,boolean,uuid,uuid,boolean),
  public.admin_update_employee_record(uuid,text,text,public.employment_type,date,boolean,uuid),
  public.phase3_shift_save_with_departments(uuid,uuid,text,text,time,time,integer,uuid[]) to authenticated;
revoke all on function public.admin_create_employee_record(uuid,uuid,text,public.app_role,text,text,public.employment_type,date,uuid,uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_create_employee_record(uuid,uuid,text,public.app_role,text,text,public.employment_type,date,uuid,uuid)
  to service_role;
commit;
