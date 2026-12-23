begin;

create table public.shift_availability_cutoff_settings (
  effective_week date primary key,
  cutoff_weekday smallint not null check (cutoff_weekday between 1 and 7),
  cutoff_time time not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  constraint shift_availability_cutoff_week_valid
    check (isfinite(effective_week) and extract(isodow from effective_week) = 1)
);

alter table public.shift_availability_cutoff_settings enable row level security;
revoke all on table public.shift_availability_cutoff_settings from public, anon, authenticated, service_role;
grant select on table public.shift_availability_cutoff_settings to authenticated;

create policy "Admins read availability cutoff settings"
  on public.shift_availability_cutoff_settings for select to authenticated
  using (public.phase3_is_admin());

do $$
declare
  local_date date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
  current_week date;
begin
  current_week := local_date - (extract(isodow from local_date)::integer - 1);
  insert into public.shift_availability_cutoff_settings (effective_week, cutoff_weekday, cutoff_time)
  values (current_week, 7, time '12:00')
  on conflict (effective_week) do nothing;
end;
$$;

create or replace function public.phase3_availability_period()
returns table (
  registration_week date,
  target_week date,
  cutoff_weekday smallint,
  cutoff_time time,
  cutoff_at timestamptz,
  is_open boolean,
  server_now timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_now timestamptz := clock_timestamp();
  local_date date;
  current_week date;
  configured_weekday smallint;
  configured_time time;
  deadline timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  local_date := (v_now at time zone 'Asia/Ho_Chi_Minh')::date;
  current_week := local_date - (extract(isodow from local_date)::integer - 1);

  select settings.cutoff_weekday, settings.cutoff_time
    into configured_weekday, configured_time
  from public.shift_availability_cutoff_settings settings
  where settings.effective_week <= current_week
  order by settings.effective_week desc
  limit 1;
  if not found then
    raise exception 'Availability cutoff settings are missing' using errcode = '55000';
  end if;

  deadline := ((current_week + (configured_weekday::integer - 1)) + configured_time)
    at time zone 'Asia/Ho_Chi_Minh';
  return query select current_week, current_week + 7, configured_weekday, configured_time,
    deadline, v_now < deadline, v_now;
end;
$$;

create or replace function public.phase3_availability_get_settings()
returns table (
  registration_week date,
  next_registration_week date,
  active_weekday smallint,
  active_time time,
  active_from_week date,
  pending_weekday smallint,
  pending_time time,
  pending_from_week date
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_now timestamptz := clock_timestamp();
  local_date date;
  current_week date;
  active_day smallint;
  active_cutoff time;
  active_effective_week date;
  pending_day smallint;
  pending_cutoff time;
  pending_effective_week date;
begin
  if not public.phase3_is_admin() then
    raise exception 'ADMIN role required' using errcode = '42501';
  end if;
  local_date := (v_now at time zone 'Asia/Ho_Chi_Minh')::date;
  current_week := local_date - (extract(isodow from local_date)::integer - 1);

  select settings.cutoff_weekday, settings.cutoff_time, settings.effective_week
    into active_day, active_cutoff, active_effective_week
  from public.shift_availability_cutoff_settings settings
  where settings.effective_week <= current_week
  order by settings.effective_week desc
  limit 1;
  if not found then
    raise exception 'Availability cutoff settings are missing' using errcode = '55000';
  end if;

  select settings.cutoff_weekday, settings.cutoff_time, settings.effective_week
    into pending_day, pending_cutoff, pending_effective_week
  from public.shift_availability_cutoff_settings settings
  where settings.effective_week = current_week + 7;

  return query select current_week, current_week + 7, active_day, active_cutoff, active_effective_week,
    pending_day, pending_cutoff, pending_effective_week;
end;
$$;

create or replace function public.phase3_availability_save_settings(
  p_cutoff_weekday smallint,
  p_cutoff_time time
) returns date
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_now timestamptz;
  local_date date;
  current_week date;
  effective_week date;
begin
  if not public.phase3_is_admin() then
    raise exception 'ADMIN role required' using errcode = '42501';
  end if;
  if p_cutoff_weekday is null or p_cutoff_weekday not between 1 and 7 or p_cutoff_time is null then
    raise exception 'Invalid availability cutoff' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('shift_availability_cutoff_settings', 0));
  if not public.phase3_is_admin() then
    raise exception 'ADMIN role required' using errcode = '42501';
  end if;
  v_now := clock_timestamp();
  local_date := (v_now at time zone 'Asia/Ho_Chi_Minh')::date;
  current_week := local_date - (extract(isodow from local_date)::integer - 1);
  effective_week := current_week + 7;

  insert into public.shift_availability_cutoff_settings (
    effective_week, cutoff_weekday, cutoff_time, updated_at, updated_by
  ) values (
    effective_week, p_cutoff_weekday, p_cutoff_time, v_now, auth.uid()
  )
  on conflict (effective_week) do update set
    cutoff_weekday = excluded.cutoff_weekday,
    cutoff_time = excluded.cutoff_time,
    updated_at = excluded.updated_at,
    updated_by = excluded.updated_by;
  return effective_week;
end;
$$;

create or replace function public.phase3_save_shift_availability(
  p_week date,
  p_selections jsonb
) returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  caller_id uuid := auth.uid();
  target_branch uuid;
  submitted_count integer;
  distinct_count integer;
  saved_count integer;
  period record;
begin
  if caller_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_week is null or not isfinite(p_week) or extract(isodow from p_week) <> 1 then
    raise exception 'Invalid availability week' using errcode = '22023';
  end if;
  if jsonb_typeof(p_selections) is distinct from 'array' then
    raise exception 'Invalid availability selections' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.employees e
    join public.profiles p on p.id = e.user_id
    where e.user_id = caller_id and e.is_active and p.role = 'EMPLOYEE'
  ) then
    raise exception 'Active employee required' using errcode = '42501';
  end if;

  select a.branch_id into target_branch
  from public.branch_assignments a
  where a.user_id = caller_id and a.ended_at is null
  limit 1;
  if target_branch is null then
    raise exception 'Active branch assignment required' using errcode = '42501';
  end if;

  perform public.phase3_lock_mutation(array[caller_id], array[target_branch]);
  perform pg_advisory_xact_lock(hashtextextended(caller_id::text || ':' || p_week::text, 0));

  if not exists (
    select 1 from public.employees e
    join public.profiles p on p.id = e.user_id
    join public.branch_assignments a on a.user_id = e.user_id
    join public.branches b on b.id = a.branch_id
    where e.user_id = caller_id and e.is_active and p.role = 'EMPLOYEE'
      and a.branch_id = target_branch and a.ended_at is null and b.is_active
  ) then
    raise exception 'Active branch assignment required' using errcode = '42501';
  end if;

  select * into period from public.phase3_availability_period();
  if not found or not period.is_open or p_week is distinct from period.target_week then
    raise exception 'AVAILABILITY_PERIOD_CLOSED' using errcode = '22023';
  end if;

  select count(*), count(distinct (item.work_date, item.shift_id))
    into submitted_count, distinct_count
  from jsonb_to_recordset(p_selections) as item(shift_id uuid, work_date date);
  if submitted_count <> distinct_count
      or exists (
        select 1 from jsonb_to_recordset(p_selections) as item(shift_id uuid, work_date date)
        where item.shift_id is null or item.work_date is null
          or item.work_date < p_week or item.work_date > p_week + 6
      ) then
    raise exception 'Invalid availability selections' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_selections) as item(shift_id uuid, work_date date)
    left join public.shifts s on s.id = item.shift_id and s.branch_id = target_branch
    where not exists (
      select 1 from public.shift_availability old
      where old.employee_id = caller_id and old.branch_id = target_branch
        and old.shift_id = item.shift_id and old.work_date = item.work_date
    )
      and (
        s.id is null
        or not s.is_active
        or not exists (
          select 1 from public.branch_assignments a
          where a.user_id = caller_id and a.branch_id = target_branch
            and a.assigned_at <= item.work_date
            and (a.ended_at is null or a.ended_at >= item.work_date)
        )
        or ((item.work_date + s.start_time) at time zone 'Asia/Ho_Chi_Minh') <= clock_timestamp()
      )
  ) then
    raise exception 'Invalid or unavailable shift template' using errcode = '22023';
  end if;

  select * into period from public.phase3_availability_period();
  if not found or not period.is_open or p_week is distinct from period.target_week then
    raise exception 'AVAILABILITY_PERIOD_CLOSED' using errcode = '22023';
  end if;

  delete from public.shift_availability a
  where a.employee_id = caller_id and a.branch_id = target_branch
    and a.work_date between p_week and p_week + 6
    and not exists (
      select 1 from jsonb_to_recordset(p_selections) as item(shift_id uuid, work_date date)
      where item.shift_id = a.shift_id and item.work_date = a.work_date
    );

  insert into public.shift_availability (employee_id, branch_id, shift_id, work_date)
  select caller_id, target_branch, item.shift_id, item.work_date
  from jsonb_to_recordset(p_selections) as item(shift_id uuid, work_date date)
  on conflict (employee_id, shift_id, work_date) do nothing;

  get diagnostics saved_count = row_count;
  return saved_count;
end;
$$;

revoke all on table public.shift_availability_cutoff_settings from service_role;
revoke all on function public.phase3_availability_period() from public, anon, service_role;
revoke all on function public.phase3_availability_get_settings() from public, anon, authenticated, service_role;
revoke all on function public.phase3_availability_save_settings(smallint, time) from public, anon, authenticated, service_role;
revoke all on function public.phase3_save_shift_availability(date, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.phase3_availability_period() to authenticated;
grant execute on function public.phase3_availability_get_settings() to authenticated;
grant execute on function public.phase3_availability_save_settings(smallint, time) to authenticated;
grant execute on function public.phase3_save_shift_availability(date, jsonb) to authenticated;

commit;
