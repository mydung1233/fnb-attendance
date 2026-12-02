-- Phase 3A: shift templates and work schedules.
-- Local preparation only. Do not apply remotely without owner approval.

create extension if not exists btree_gist with schema extensions;

create type public.work_schedule_status as enum ('SCHEDULED', 'CANCELLED');

create or replace function public.phase3_shift_duration_minutes(p_start time, p_end time)
returns integer
language sql
immutable
set search_path = pg_catalog, public
as $$
  select case when p_end > p_start
    then floor(extract(epoch from (p_end - p_start)) / 60)::integer
    else floor(extract(epoch from (p_end - p_start + interval '24 hours')) / 60)::integer
  end;
$$;

create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete restrict,
  code text not null,
  name text not null,
  start_time time not null,
  end_time time not null,
  break_minutes integer not null default 0,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shifts_code_not_blank check (length(trim(code)) between 1 and 32),
  constraint shifts_name_not_blank check (length(trim(name)) between 1 and 120),
  constraint shifts_time_valid check (start_time <> end_time and start_time < time '24:00' and end_time < time '24:00'),
  constraint shifts_break_valid check (break_minutes >= 0 and break_minutes < public.phase3_shift_duration_minutes(start_time, end_time)),
  constraint shifts_id_branch_unique unique (id, branch_id),
  constraint shifts_code_branch_unique unique (branch_id, code)
);

create index shifts_branch_active_index on public.shifts (branch_id, is_active, code);

create or replace function public.phase3_normalize_shift()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'UPDATE' and new.branch_id <> old.branch_id then
    raise exception 'Shift branch cannot be changed' using errcode = '23514';
  end if;
  new.code := upper(trim(new.code));
  new.name := trim(new.name);
  return new;
end;
$$;

create trigger shifts_normalize_values
  before insert or update on public.shifts
  for each row execute procedure public.phase3_normalize_shift();

create table public.work_schedules (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(user_id) on delete restrict,
  branch_id uuid not null references public.branches(id) on delete restrict,
  shift_id uuid not null,
  work_date date not null,
  scheduled_start_at timestamptz not null,
  scheduled_end_at timestamptz not null,
  shift_code_snapshot text not null,
  shift_name_snapshot text not null,
  break_minutes_snapshot integer not null,
  status public.work_schedule_status not null default 'SCHEDULED',
  note text,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles(id) on delete restrict,
  cancel_reason text,
  constraint work_schedules_shift_branch_fk foreign key (shift_id, branch_id) references public.shifts(id, branch_id) on delete restrict,
  constraint work_schedules_time_order check (isfinite(work_date) and scheduled_end_at > scheduled_start_at),
  constraint work_schedules_note_length check (length(note) <= 500),
  constraint work_schedules_snapshot_valid check (length(trim(shift_code_snapshot)) > 0 and length(trim(shift_name_snapshot)) > 0 and break_minutes_snapshot >= 0),
  constraint work_schedules_cancelled_metadata check (
    (status = 'CANCELLED' and cancelled_at is not null and cancelled_by is not null and length(trim(coalesce(cancel_reason, ''))) between 1 and 500)
    or (status = 'SCHEDULED' and cancelled_at is null and cancelled_by is null and cancel_reason is null)
  )
);

create index work_schedules_employee_date_index on public.work_schedules (employee_id, work_date, scheduled_start_at);
create index work_schedules_branch_date_index on public.work_schedules (branch_id, work_date, scheduled_start_at);
create index work_schedules_status_date_index on public.work_schedules (status, work_date);

alter table public.work_schedules
  add constraint work_schedules_no_employee_overlap
  exclude using gist (
    employee_id with =,
    tstzrange(scheduled_start_at, scheduled_end_at, '[)') with &&
  ) where (status = 'SCHEDULED');

create or replace function public.phase3_schedule_audit()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.updated_by := coalesce(auth.uid(), new.updated_by);
    new.created_at := clock_timestamp();
    new.updated_at := new.created_at;
  else
    new.updated_by := coalesce(auth.uid(), new.updated_by);
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.updated_at := clock_timestamp();
  end if;
  return new;
end;
$$;

create trigger shifts_phase3_audit
  before insert or update on public.shifts
  for each row execute procedure public.phase3_schedule_audit();
create trigger work_schedules_phase3_audit
  before insert or update on public.work_schedules
  for each row execute procedure public.phase3_schedule_audit();

create or replace function public.phase3_is_admin()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select auth.uid() is not null and exists (
    select 1 from public.profiles where id = auth.uid() and role = 'ADMIN'
  );
$$;

create or replace function public.phase3_can_manage_branch(requested_branch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select public.phase3_is_admin()
  or exists (
    select 1
    from public.employees employee_record
    join public.branch_assignments assignment on assignment.user_id = employee_record.user_id
    join public.branches branch on branch.id = assignment.branch_id
    join public.profiles profile on profile.id = employee_record.user_id
    where employee_record.user_id = auth.uid()
      and employee_record.is_active
      and profile.role = 'MANAGER'
      and assignment.branch_id = requested_branch_id
      and assignment.ended_at is null
      and assignment.assigned_at <= (now() at time zone 'Asia/Ho_Chi_Minh')::date
      and branch.is_active
  );
$$;


-- Actor profile, sorted Phase 2 advisory keys, employee rows, branch rows,
-- then the shift/schedule row. FK KEY SHARE is compatible with these parent locks.
create or replace function public.phase3_lock_mutation(employee_ids uuid[], branch_ids uuid[])
returns void language plpgsql
set search_path = pg_catalog, public
as $$
declare employee_id uuid;
begin
  perform 1 from public.profiles where id = auth.uid() for share;
  if not public.phase3_is_admin() then
    employee_ids := employee_ids || array[auth.uid()];
  end if;
  for employee_id in
    select distinct id from unnest(employee_ids) as ids(id) where id is not null order by id
  loop
    perform pg_advisory_xact_lock(hashtextextended(employee_id::text, 0));
  end loop;
  perform 1 from public.employees where user_id = any(employee_ids) order by user_id for share;
  perform 1 from public.branches where id = any(branch_ids) order by id for no key update;
end;
$$;

create or replace function public.admin_assign_user_to_branch(requested_user_id uuid, requested_branch_id uuid)
returns void language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare business_date date;
begin
  if not public.phase3_is_admin() then raise exception 'ADMIN role required' using errcode = '42501'; end if;
  perform public.phase3_lock_mutation(array[requested_user_id], array[requested_branch_id]);
  if not public.phase3_is_admin() then raise exception 'ADMIN role required' using errcode = '42501'; end if;
  if not exists (select 1 from public.employees where user_id = requested_user_id and is_active) then
    raise exception 'Active employee record required' using errcode = '23514';
  end if;
  if not exists (select 1 from public.branches where id = requested_branch_id and is_active) then
    raise exception 'Active branch required' using errcode = '23514';
  end if;
  business_date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  update public.branch_assignments set ended_at = business_date
    where user_id = requested_user_id and ended_at is null;
  insert into public.branch_assignments (user_id, branch_id, assigned_at)
    values (requested_user_id, requested_branch_id, business_date);
end;
$$;

alter table public.branch_assignments alter column assigned_at
  set default ((now() at time zone 'Asia/Ho_Chi_Minh')::date);
revoke insert, update, delete, truncate on public.branch_assignments from authenticated;

create or replace function public.phase3_shift_create(
  requested_branch_id uuid,
  requested_code text,
  requested_name text,
  requested_start_time time,
  requested_end_time time,
  requested_break_minutes integer default 0
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare created_id uuid;
begin
  if not public.phase3_can_manage_branch(requested_branch_id) then
    raise exception 'Branch management permission required' using errcode = '42501';
  end if;
  perform public.phase3_lock_mutation(array[]::uuid[], array[requested_branch_id]);
  if not public.phase3_can_manage_branch(requested_branch_id) then raise exception 'Branch scheduling permission required' using errcode = '42501'; end if;
  if not exists (select 1 from public.branches where id = requested_branch_id and is_active) then
    raise exception 'Active branch required' using errcode = '23514';
  end if;
  insert into public.shifts (branch_id, code, name, start_time, end_time, break_minutes)
    values (requested_branch_id, requested_code, requested_name, requested_start_time, requested_end_time, requested_break_minutes)
    returning id into created_id;
  return created_id;
end;
$$;

create or replace function public.phase3_shift_update(
  requested_shift_id uuid,
  requested_code text,
  requested_name text,
  requested_start_time time,
  requested_end_time time,
  requested_break_minutes integer
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare target_branch uuid;
begin
  select branch_id into target_branch from public.shifts where id = requested_shift_id;
  if target_branch is null or not public.phase3_can_manage_branch(target_branch) then
    raise exception 'Shift management permission required' using errcode = '42501';
  end if;
  perform public.phase3_lock_mutation(array[]::uuid[], array[target_branch]);
  select branch_id into target_branch from public.shifts where id = requested_shift_id for update;
  if not found or not public.phase3_can_manage_branch(target_branch) then
    raise exception 'Shift management permission required' using errcode = '42501';
  end if;
  update public.shifts
    set code = requested_code, name = requested_name, start_time = requested_start_time,
        end_time = requested_end_time, break_minutes = requested_break_minutes
    where id = requested_shift_id;
end;
$$;

create or replace function public.phase3_shift_set_active(requested_shift_id uuid, requested_is_active boolean)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare target_branch uuid;
begin
  select branch_id into target_branch from public.shifts where id = requested_shift_id;
  if target_branch is null or not public.phase3_can_manage_branch(target_branch) then
    raise exception 'Shift management permission required' using errcode = '42501';
  end if;
  perform public.phase3_lock_mutation(array[]::uuid[], array[target_branch]);
  select branch_id into target_branch from public.shifts where id = requested_shift_id for update;
  if not found or not public.phase3_can_manage_branch(target_branch) then
    raise exception 'Shift management permission required' using errcode = '42501';
  end if;
  update public.shifts set is_active = requested_is_active where id = requested_shift_id;
end;
$$;

create or replace function public.phase3_schedule_times(
  requested_shift_id uuid,
  requested_branch_id uuid,
  requested_work_date date,
  out start_at timestamptz,
  out end_at timestamptz,
  out snapshot_code text,
  out snapshot_name text,
  out snapshot_break integer
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare shift_record public.shifts%rowtype;
begin
  select * into shift_record from public.shifts where id = requested_shift_id and branch_id = requested_branch_id;
  if not found then raise exception 'Shift does not belong to branch' using errcode = '23503'; end if;
  start_at := (requested_work_date + shift_record.start_time) at time zone 'Asia/Ho_Chi_Minh';
  end_at := ((case when shift_record.end_time < shift_record.start_time then requested_work_date + 1 else requested_work_date end) + shift_record.end_time) at time zone 'Asia/Ho_Chi_Minh';
  snapshot_code := shift_record.code;
  snapshot_name := shift_record.name;
  snapshot_break := shift_record.break_minutes;
end;
$$;

create or replace function public.phase3_validate_schedule_target(
  requested_employee_id uuid,
  requested_branch_id uuid,
  requested_shift_id uuid,
  requested_work_date date,
  require_active_shift boolean
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.phase3_can_manage_branch(requested_branch_id) then raise exception 'Branch scheduling permission required' using errcode = '42501'; end if;
  if not exists (select 1 from public.branches where id = requested_branch_id and is_active) then raise exception 'Active branch required' using errcode = '23514'; end if;
  if requested_employee_id is null or requested_branch_id is null or requested_shift_id is null
      or requested_work_date is null or not isfinite(requested_work_date) then
    raise exception 'Employee, branch, shift and finite work date are required' using errcode = '22023';
  end if;
  if not exists (select 1 from public.branch_assignments assignment where assignment.user_id = requested_employee_id and assignment.branch_id = requested_branch_id and assignment.ended_at is null and assignment.assigned_at <= (now() at time zone 'Asia/Ho_Chi_Minh')::date) then raise exception 'Employee is not currently assigned to branch' using errcode = '42501'; end if;
  if not exists (select 1 from public.employees where user_id = requested_employee_id and is_active) then raise exception 'Active employee required' using errcode = '23514'; end if;
  if require_active_shift and not exists (select 1 from public.shifts where id = requested_shift_id and branch_id = requested_branch_id and is_active) then raise exception 'Active shift required' using errcode = '23514'; end if;
end;
$$;

create or replace function public.phase3_work_schedule_create(
  requested_employee_id uuid,
  requested_branch_id uuid,
  requested_shift_id uuid,
  requested_work_date date,
  requested_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare schedule_id uuid; start_at timestamptz; end_at timestamptz; code_snapshot text; name_snapshot text; break_snapshot integer;
begin
  if not public.phase3_can_manage_branch(requested_branch_id) then raise exception 'Branch scheduling permission required' using errcode = '42501'; end if;
  perform public.phase3_lock_mutation(array[requested_employee_id], array[requested_branch_id]);
  perform public.phase3_validate_schedule_target(requested_employee_id, requested_branch_id, requested_shift_id, requested_work_date, true);
  select * into start_at, end_at, code_snapshot, name_snapshot, break_snapshot from public.phase3_schedule_times(requested_shift_id, requested_branch_id, requested_work_date);
  if start_at <= clock_timestamp() then raise exception 'Schedule must start in the future' using errcode = '22023'; end if;
  insert into public.work_schedules (employee_id, branch_id, shift_id, work_date, scheduled_start_at, scheduled_end_at, shift_code_snapshot, shift_name_snapshot, break_minutes_snapshot, note)
    values (requested_employee_id, requested_branch_id, requested_shift_id, requested_work_date, start_at, end_at, code_snapshot, name_snapshot, break_snapshot, nullif(trim(requested_note), ''))
    returning id into schedule_id;
  return schedule_id;
exception when exclusion_violation then
  raise exception 'Employee already has an overlapping schedule' using errcode = '23P01';
end;
$$;

create or replace function public.phase3_work_schedule_bulk_create(requested_branch_id uuid, requested_shift_id uuid, requested_entries jsonb)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare entry_record record; employee_ids uuid[]; created_count integer := 0; start_at timestamptz; end_at timestamptz; code_snapshot text; name_snapshot text; break_snapshot integer;
begin
  if not public.phase3_can_manage_branch(requested_branch_id) then raise exception 'Branch scheduling permission required' using errcode = '42501'; end if;
  if jsonb_typeof(requested_entries) is distinct from 'array' then raise exception 'Bulk entries must be an array' using errcode = '22023'; end if;
  if jsonb_array_length(requested_entries) = 0 then raise exception 'Bulk entries must be non-empty' using errcode = '22023'; end if;
  if jsonb_array_length(requested_entries) > 200 then raise exception 'Bulk scheduling is limited to 200 records' using errcode = '22023'; end if;
  if exists (
    select 1 from jsonb_array_elements(requested_entries) as e(value)
    where jsonb_typeof(value) <> 'object'
      or jsonb_typeof(value->'employee_id') is distinct from 'string'
      or jsonb_typeof(value->'work_date') is distinct from 'string'
      or (value ? 'note' and jsonb_typeof(value->'note') not in ('null', 'string'))
  ) then raise exception 'Invalid bulk entry shape' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_to_recordset(requested_entries) as e(employee_id uuid, work_date date) group by employee_id, work_date having count(*) > 1) then raise exception 'Duplicate employee/work_date input' using errcode = '23505'; end if;
  select array_agg(distinct employee_id) into employee_ids
    from jsonb_to_recordset(requested_entries) as e(employee_id uuid, work_date date);
  perform public.phase3_lock_mutation(employee_ids, array[requested_branch_id]);
  if not public.phase3_can_manage_branch(requested_branch_id) then raise exception 'Branch scheduling permission required' using errcode = '42501'; end if;
  for entry_record in select * from jsonb_to_recordset(requested_entries) as e(employee_id uuid, work_date date, note text) order by employee_id, work_date loop
    begin
      perform public.phase3_validate_schedule_target(entry_record.employee_id, requested_branch_id, requested_shift_id, entry_record.work_date, true);
      select * into start_at, end_at, code_snapshot, name_snapshot, break_snapshot from public.phase3_schedule_times(requested_shift_id, requested_branch_id, entry_record.work_date);
      if start_at <= clock_timestamp() then raise exception 'Schedule must start in the future' using errcode = '22023'; end if;
      insert into public.work_schedules (employee_id, branch_id, shift_id, work_date, scheduled_start_at, scheduled_end_at, shift_code_snapshot, shift_name_snapshot, break_minutes_snapshot, note)
        values (entry_record.employee_id, requested_branch_id, requested_shift_id, entry_record.work_date, start_at, end_at, code_snapshot, name_snapshot, break_snapshot, nullif(trim(entry_record.note), ''));
      created_count := created_count + 1;
    exception when others then
      raise exception using
        errcode = sqlstate,
        message = case sqlstate
          when '23P01' then 'Employee already has an overlapping schedule'
          when '42501' then 'Employee is not eligible for scheduling in this branch'
          when '22023' then 'Schedule requires a valid work date and a future start'
          when '22008' then 'Work date is outside the supported range'
          when '23514' then 'Scheduling target is inactive or entry data is invalid'
          else 'Bulk schedule entry rejected'
        end,
        detail = jsonb_build_object(
          'employee_id', entry_record.employee_id,
          'work_date', entry_record.work_date
        )::text;
    end;
  end loop;
  return created_count;
end;
$$;

create or replace function public.phase3_work_schedule_update(
  requested_schedule_id uuid,
  requested_employee_id uuid,
  requested_branch_id uuid,
  requested_shift_id uuid,
  requested_work_date date,
  requested_note text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  current_record public.work_schedules%rowtype;
  source_employee uuid;
  source_branch uuid;
  refresh_snapshot boolean;
begin
  select employee_id, branch_id into source_employee, source_branch
    from public.work_schedules where id = requested_schedule_id;
  if not found or not public.phase3_can_manage_branch(source_branch)
      or not public.phase3_can_manage_branch(requested_branch_id) then
    raise exception 'Schedule management permission required' using errcode = '42501';
  end if;
  perform public.phase3_lock_mutation(array[source_employee, requested_employee_id], array[source_branch, requested_branch_id]);
  select * into current_record from public.work_schedules where id = requested_schedule_id for update;
  if not found or not public.phase3_can_manage_branch(current_record.branch_id)
      or not public.phase3_can_manage_branch(requested_branch_id) then
    raise exception 'Schedule management permission required' using errcode = '42501';
  end if;
  if (source_employee, source_branch) is distinct from (current_record.employee_id, current_record.branch_id) then
    raise exception 'Schedule assignment changed concurrently; retry' using errcode = '40001';
  end if;
  if current_record.status <> 'SCHEDULED' or current_record.scheduled_start_at <= clock_timestamp() then
    raise exception 'Only scheduled work before start may be updated' using errcode = '22023';
  end if;
  refresh_snapshot := (current_record.shift_id, current_record.branch_id, current_record.work_date)
    is distinct from (requested_shift_id, requested_branch_id, requested_work_date);
  if refresh_snapshot or current_record.employee_id is distinct from requested_employee_id then
    perform public.phase3_validate_schedule_target(requested_employee_id, requested_branch_id, requested_shift_id, requested_work_date, refresh_snapshot);
  end if;
  if refresh_snapshot then
    select * into current_record.scheduled_start_at, current_record.scheduled_end_at,
      current_record.shift_code_snapshot, current_record.shift_name_snapshot, current_record.break_minutes_snapshot
      from public.phase3_schedule_times(requested_shift_id, requested_branch_id, requested_work_date);
  end if;
  if current_record.scheduled_start_at <= clock_timestamp() then raise exception 'Schedule must start in the future' using errcode = '22023'; end if;
  update public.work_schedules set employee_id = requested_employee_id, branch_id = requested_branch_id,
    shift_id = requested_shift_id, work_date = requested_work_date,
    scheduled_start_at = current_record.scheduled_start_at, scheduled_end_at = current_record.scheduled_end_at,
    shift_code_snapshot = current_record.shift_code_snapshot, shift_name_snapshot = current_record.shift_name_snapshot,
    break_minutes_snapshot = current_record.break_minutes_snapshot, note = nullif(trim(requested_note), '')
    where id = requested_schedule_id;
exception when exclusion_violation then
  raise exception 'Employee already has an overlapping schedule' using errcode = '23P01';
end;
$$;

create or replace function public.phase3_work_schedule_cancel(requested_schedule_id uuid, requested_cancel_reason text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  current_record public.work_schedules%rowtype;
  source_employee uuid;
  source_branch uuid;
  mutation_time timestamptz;
begin
  select employee_id, branch_id into source_employee, source_branch
    from public.work_schedules where id = requested_schedule_id;
  if not found or not public.phase3_can_manage_branch(source_branch) then
    raise exception 'Schedule management permission required' using errcode = '42501';
  end if;
  perform public.phase3_lock_mutation(array[source_employee], array[source_branch]);
  select * into current_record from public.work_schedules where id = requested_schedule_id for update;
  if not found or not public.phase3_can_manage_branch(current_record.branch_id) then
    raise exception 'Schedule management permission required' using errcode = '42501';
  end if;
  if (source_employee, source_branch) is distinct from (current_record.employee_id, current_record.branch_id) then
    raise exception 'Schedule assignment changed concurrently; retry' using errcode = '40001';
  end if;
  mutation_time := clock_timestamp();
  if current_record.status <> 'SCHEDULED' or current_record.scheduled_start_at <= mutation_time then
    raise exception 'Only scheduled work before start may be cancelled' using errcode = '22023';
  end if;
  if length(trim(coalesce(requested_cancel_reason, ''))) not between 1 and 500 then
    raise exception 'Cancel reason must contain 1 to 500 characters' using errcode = '22023';
  end if;
  update public.work_schedules set status = 'CANCELLED', cancelled_at = mutation_time,
    cancelled_by = auth.uid(), cancel_reason = trim(requested_cancel_reason)
    where id = requested_schedule_id;
end;
$$;

create or replace function public.phase3_list_schedule_validity()
returns table (schedule_id uuid, is_currently_valid boolean, validity_warning text)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select schedule.id, warning.reason is null, warning.reason
  from public.work_schedules schedule
  join public.employees employee_record on employee_record.user_id = schedule.employee_id
  join public.branches branch on branch.id = schedule.branch_id
  cross join lateral (select case
    when not employee_record.is_active then 'EMPLOYEE_INACTIVE'
    when not branch.is_active then 'BRANCH_INACTIVE'
    when not exists (
      select 1 from public.branch_assignments assignment
      where assignment.user_id = schedule.employee_id and assignment.branch_id = schedule.branch_id
        and assignment.ended_at is null
        and assignment.assigned_at <= (now() at time zone 'Asia/Ho_Chi_Minh')::date
    ) then 'ASSIGNMENT_INVALID'
  end as reason) warning
  where schedule.status = 'SCHEDULED' and schedule.scheduled_start_at > statement_timestamp()
    and (public.phase3_can_manage_branch(schedule.branch_id)
      or (schedule.employee_id = auth.uid() and employee_record.is_active
        and exists (select 1 from public.profiles where id = auth.uid() and role = 'EMPLOYEE')));
$$;

alter table public.shifts enable row level security;
alter table public.work_schedules enable row level security;
revoke all on table public.shifts, public.work_schedules from public, anon, authenticated;
grant select on table public.shifts, public.work_schedules to authenticated;

create policy "Phase3 permitted shift reads" on public.shifts for select to authenticated
  using (public.phase3_is_admin() or public.phase3_can_manage_branch(branch_id));

create policy "Phase3 permitted schedule reads" on public.work_schedules for select to authenticated
  using (
    public.phase3_is_admin()
    or public.phase3_can_manage_branch(branch_id)
    or (employee_id = auth.uid() and exists (select 1 from public.employees employee_record join public.profiles profile on profile.id = employee_record.user_id where employee_record.user_id = auth.uid() and employee_record.is_active and profile.role = 'EMPLOYEE'))
  );

revoke all on table public.shifts, public.work_schedules from service_role;
grant select, delete on table public.shifts, public.work_schedules to service_role;
revoke all on function public.phase3_is_admin() from public, anon;
revoke all on function public.phase3_can_manage_branch(uuid) from public, anon;
revoke all on function public.phase3_shift_create(uuid, text, text, time, time, integer) from public, anon;
revoke all on function public.phase3_shift_update(uuid, text, text, time, time, integer) from public, anon;
revoke all on function public.phase3_shift_set_active(uuid, boolean) from public, anon;
revoke all on function public.phase3_work_schedule_create(uuid, uuid, uuid, date, text) from public, anon;
revoke all on function public.phase3_work_schedule_bulk_create(uuid, uuid, jsonb) from public, anon;
revoke all on function public.phase3_work_schedule_update(uuid, uuid, uuid, uuid, date, text) from public, anon;
revoke all on function public.phase3_work_schedule_cancel(uuid, text) from public, anon;
revoke all on function public.phase3_list_schedule_validity() from public, anon;
grant execute on function public.phase3_shift_create(uuid, text, text, time, time, integer) to authenticated;
grant execute on function public.phase3_shift_update(uuid, text, text, time, time, integer) to authenticated;
grant execute on function public.phase3_shift_set_active(uuid, boolean) to authenticated;
grant execute on function public.phase3_work_schedule_create(uuid, uuid, uuid, date, text) to authenticated;
grant execute on function public.phase3_work_schedule_bulk_create(uuid, uuid, jsonb) to authenticated;
grant execute on function public.phase3_work_schedule_update(uuid, uuid, uuid, uuid, date, text) to authenticated;
grant execute on function public.phase3_work_schedule_cancel(uuid, text) to authenticated;
grant execute on function public.phase3_list_schedule_validity() to authenticated;

revoke all on function public.phase3_shift_duration_minutes(time, time) from public, anon, authenticated;
revoke all on function public.phase3_normalize_shift() from public, anon, authenticated;
revoke all on function public.phase3_lock_mutation(uuid[], uuid[]) from public, anon, authenticated;
revoke all on function public.phase3_schedule_audit() from public, anon, authenticated;
revoke all on function public.phase3_schedule_times(uuid, uuid, date) from public, anon, authenticated;
revoke all on function public.phase3_validate_schedule_target(uuid, uuid, uuid, date, boolean) from public, anon, authenticated;
grant execute on function public.phase3_is_admin() to authenticated;
grant execute on function public.phase3_can_manage_branch(uuid) to authenticated;

comment on table public.shifts is 'Phase 3 shift templates. Deactivation preserves existing schedule snapshots.';
comment on table public.work_schedules is 'Phase 3 schedules. Attendance statuses are intentionally out of scope.';
