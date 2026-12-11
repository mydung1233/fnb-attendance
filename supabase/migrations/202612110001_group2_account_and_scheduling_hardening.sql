begin;

-- 1. Avatar storage bucket (2 MiB limit, JPEG/PNG/WebP) with per-UID object isolation.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy avatars_authenticated_read on storage.objects
for select to authenticated
using (bucket_id = 'avatars');

create policy avatars_own_upload on storage.objects
for insert to authenticated
with check (
  bucket_id = 'avatars'
  and split_part(name, '/', 1) = auth.uid()::text
  and name ~ '^[0-9a-f-]+/[0-9a-z-]+$'
);

create policy avatars_own_update on storage.objects
for update to authenticated
using (
  bucket_id = 'avatars'
  and split_part(name, '/', 1) = auth.uid()::text
)
with check (
  bucket_id = 'avatars'
  and split_part(name, '/', 1) = auth.uid()::text
);

create policy avatars_own_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'avatars'
  and split_part(name, '/', 1) = auth.uid()::text
);

-- 2. Historical branch actor labels for authorized branch managers and admins.
create function public.phase3_branch_actor_labels(
  p_branch uuid,
  p_user_ids uuid[]
)
returns table (
  user_id uuid,
  full_name text,
  employee_code text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.phase3_can_manage_branch(p_branch) then
    raise exception 'Branch scheduling permission required' using errcode = '42501';
  end if;
  if p_user_ids is null or array_position(p_user_ids, null) is not null or cardinality(p_user_ids) > 500 then
    raise exception 'Invalid user label lookup' using errcode = '22023';
  end if;
  if cardinality(p_user_ids) = 0 then
    return;
  end if;

  return query
  select
    p.id as user_id,
    nullif(btrim(p.full_name), '') as full_name,
    e.employee_code
  from public.profiles p
  left join public.employees e on e.user_id = p.id
  where p.id = any(p_user_ids)
    and (
      exists (
        select 1 from public.branch_assignments b
        where b.branch_id = p_branch and b.user_id = p.id
      )
      or exists (
        select 1 from public.work_schedules w
        where w.branch_id = p_branch
          and p.id in (w.employee_id, w.created_by, w.cancelled_by)
      )
      or exists (
        select 1 from public.employee_requests r
        where r.branch_id = p_branch
          and p.id in (r.employee_id, r.counterpart_id, r.decided_by)
      )
    );
end;
$$;

-- 3. Atomic template-version checked single schedule creation.
create function public.phase3_work_schedule_create_checked(
  requested_employee_id uuid,
  requested_branch_id uuid,
  requested_shift_id uuid,
  requested_work_date date,
  requested_shift_version timestamptz,
  requested_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  schedule_id uuid;
  start_at timestamptz;
  end_at timestamptz;
  code_snapshot text;
  name_snapshot text;
  break_snapshot integer;
  current_shift public.shifts%rowtype;
begin
  if not public.phase3_can_manage_branch(requested_branch_id) then
    raise exception 'Branch scheduling permission required' using errcode = '42501';
  end if;
  if requested_shift_version is null then
    raise exception 'Shift template version required' using errcode = '22023';
  end if;

  perform public.phase3_lock_mutation(array[requested_employee_id], array[requested_branch_id]);
  if not public.phase3_can_manage_branch(requested_branch_id) then
    raise exception 'Branch scheduling permission required' using errcode = '42501';
  end if;

  select * into current_shift
  from public.shifts
  where id = requested_shift_id and branch_id = requested_branch_id
  for share;

  if not found or not current_shift.is_active or current_shift.updated_at is distinct from requested_shift_version then
    raise exception 'Schedule template changed' using errcode = '40001';
  end if;

  perform public.phase3_validate_schedule_target(
    requested_employee_id, requested_branch_id, requested_shift_id, requested_work_date, true
  );
  select * into start_at, end_at, code_snapshot, name_snapshot, break_snapshot
  from public.phase3_schedule_times(requested_shift_id, requested_branch_id, requested_work_date);

  if start_at <= clock_timestamp() then
    raise exception 'Schedule must start in the future' using errcode = '22023';
  end if;

  insert into public.work_schedules (
    employee_id, branch_id, shift_id, work_date, scheduled_start_at, scheduled_end_at,
    shift_code_snapshot, shift_name_snapshot, break_minutes_snapshot, note
  )
  values (
    requested_employee_id, requested_branch_id, requested_shift_id, requested_work_date,
    start_at, end_at, code_snapshot, name_snapshot, break_snapshot, nullif(trim(requested_note), '')
  )
  returning id into schedule_id;

  return schedule_id;
exception when exclusion_violation then
  raise exception 'Employee already has an overlapping schedule' using errcode = '23P01';
end;
$$;

-- 4. Atomic template-version checked bulk schedule creation.
create function public.phase3_work_schedule_bulk_create_checked(
  requested_branch_id uuid,
  requested_shift_id uuid,
  requested_shift_version timestamptz,
  requested_entries jsonb
)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  entry_record record;
  employee_ids uuid[];
  created_count integer := 0;
  start_at timestamptz;
  end_at timestamptz;
  code_snapshot text;
  name_snapshot text;
  break_snapshot integer;
  current_shift public.shifts%rowtype;
begin
  if not public.phase3_can_manage_branch(requested_branch_id) then
    raise exception 'Branch scheduling permission required' using errcode = '42501';
  end if;
  if requested_shift_version is null then
    raise exception 'Shift template version required' using errcode = '22023';
  end if;
  if jsonb_typeof(requested_entries) is distinct from 'array' then
    raise exception 'Bulk entries must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(requested_entries) = 0 then
    raise exception 'Bulk entries must be non-empty' using errcode = '22023';
  end if;
  if jsonb_array_length(requested_entries) > 200 then
    raise exception 'Bulk scheduling is limited to 200 records' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(requested_entries) as e(value)
    where jsonb_typeof(value) <> 'object'
      or jsonb_typeof(value->'employee_id') is distinct from 'string'
      or jsonb_typeof(value->'work_date') is distinct from 'string'
      or (value ? 'note' and jsonb_typeof(value->'note') not in ('null', 'string'))
  ) then
    raise exception 'Invalid bulk entry shape' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(requested_entries) as e(employee_id uuid, work_date date)
    group by employee_id, work_date having count(*) > 1
  ) then
    raise exception 'Duplicate employee/work_date input' using errcode = '23505';
  end if;

  select array_agg(distinct employee_id) into employee_ids
  from jsonb_to_recordset(requested_entries) as e(employee_id uuid, work_date date);

  perform public.phase3_lock_mutation(employee_ids, array[requested_branch_id]);
  if not public.phase3_can_manage_branch(requested_branch_id) then
    raise exception 'Branch scheduling permission required' using errcode = '42501';
  end if;

  select * into current_shift
  from public.shifts
  where id = requested_shift_id and branch_id = requested_branch_id
  for share;

  if not found or not current_shift.is_active or current_shift.updated_at is distinct from requested_shift_version then
    raise exception 'Schedule template changed' using errcode = '40001';
  end if;

  for entry_record in
    select * from jsonb_to_recordset(requested_entries) as e(employee_id uuid, work_date date, note text)
    order by employee_id, work_date
  loop
    begin
      perform public.phase3_validate_schedule_target(
        entry_record.employee_id, requested_branch_id, requested_shift_id, entry_record.work_date, true
      );
      select * into start_at, end_at, code_snapshot, name_snapshot, break_snapshot
      from public.phase3_schedule_times(requested_shift_id, requested_branch_id, entry_record.work_date);

      if start_at <= clock_timestamp() then
        raise exception 'Schedule must start in the future' using errcode = '22023';
      end if;

      insert into public.work_schedules (
        employee_id, branch_id, shift_id, work_date, scheduled_start_at, scheduled_end_at,
        shift_code_snapshot, shift_name_snapshot, break_minutes_snapshot, note
      )
      values (
        entry_record.employee_id, requested_branch_id, requested_shift_id, entry_record.work_date,
        start_at, end_at, code_snapshot, name_snapshot, break_snapshot, nullif(trim(entry_record.note), '')
      );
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
        detail = jsonb_build_object('employee_id', entry_record.employee_id, 'work_date', entry_record.work_date)::text;
    end;
  end loop;

  return created_count;
end;
$$;

revoke all on function public.phase3_branch_actor_labels(uuid, uuid[])
  from public, anon, authenticated, service_role;
revoke all on function public.phase3_work_schedule_create_checked(uuid, uuid, uuid, date, timestamptz, text)
  from public, anon, authenticated, service_role;
revoke all on function public.phase3_work_schedule_bulk_create_checked(uuid, uuid, timestamptz, jsonb)
  from public, anon, authenticated, service_role;

grant execute on function public.phase3_branch_actor_labels(uuid, uuid[]) to authenticated;
grant execute on function public.phase3_work_schedule_create_checked(uuid, uuid, uuid, date, timestamptz, text) to authenticated;
grant execute on function public.phase3_work_schedule_bulk_create_checked(uuid, uuid, timestamptz, jsonb) to authenticated;

commit;
