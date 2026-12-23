begin;

create table public.shift_availability (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(user_id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  shift_id uuid not null,
  work_date date not null,
  created_at timestamptz not null default now(),
  constraint shift_availability_shift_branch_fk
    foreign key (shift_id, branch_id) references public.shifts(id, branch_id) on delete restrict,
  constraint shift_availability_work_date_valid check (isfinite(work_date)),
  constraint shift_availability_employee_shift_date_unique unique (employee_id, shift_id, work_date)
);

create index shift_availability_branch_week_index
  on public.shift_availability (branch_id, work_date, shift_id, employee_id);
create index shift_availability_employee_week_index
  on public.shift_availability (employee_id, work_date, shift_id);

alter table public.shift_availability enable row level security;
revoke all on table public.shift_availability from public, anon, authenticated;
revoke all on table public.shift_availability from service_role;
grant select on table public.shift_availability to authenticated;

create policy "Employees read own shift availability"
  on public.shift_availability for select to authenticated
  using (
    employee_id = auth.uid()
    and exists (
      select 1 from public.employees e
      join public.profiles p on p.id = e.user_id
      where e.user_id = auth.uid() and e.is_active and p.role = 'EMPLOYEE'
    )
  );

create policy "Managers read branch shift availability"
  on public.shift_availability for select to authenticated
  using (public.phase3_can_manage_branch(branch_id));

create policy "Employees read assigned branch shift templates"
  on public.shifts for select to authenticated
  using (
    exists (
      select 1 from public.employees e
      join public.profiles p on p.id = e.user_id
      join public.branch_assignments a on a.user_id = e.user_id
      join public.branches b on b.id = a.branch_id
      where e.user_id = auth.uid() and e.is_active and p.role = 'EMPLOYEE' and b.is_active
        and a.branch_id = shifts.branch_id and a.ended_at is null
    )
  );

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
  local_today date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
  locked_day date;
  submitted_count integer;
  distinct_count integer;
  saved_count integer;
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

  for locked_day in
    select days.day::date
    from generate_series(p_week::timestamp, (p_week + 6)::timestamp, interval '1 day') as days(day)
    where days.day::date < local_today
      or exists (
        select 1 from public.work_schedules w
        where w.employee_id = caller_id and w.work_date = days.day::date and w.status = 'SCHEDULED'
      )
  loop
    if exists (
      select shift_id from public.shift_availability
      where employee_id = caller_id and branch_id = target_branch and work_date = locked_day
      except
      select item.shift_id from jsonb_to_recordset(p_selections) as item(shift_id uuid, work_date date)
      where item.work_date = locked_day
    ) or exists (
      select item.shift_id from jsonb_to_recordset(p_selections) as item(shift_id uuid, work_date date)
      where item.work_date = locked_day
      except
      select shift_id from public.shift_availability
      where employee_id = caller_id and branch_id = target_branch and work_date = locked_day
    ) then
      raise exception 'AVAILABILITY_DAY_LOCKED' using errcode = '22023';
    end if;
  end loop;

  if exists (
    select 1
    from jsonb_to_recordset(p_selections) as item(shift_id uuid, work_date date)
    join public.shifts s on s.id = item.shift_id and s.branch_id = target_branch
    where item.work_date >= local_today
      and not exists (
        select 1 from public.work_schedules w
        where w.employee_id = caller_id and w.work_date = item.work_date and w.status = 'SCHEDULED'
      )
      and (
        not s.is_active
        or not exists (
          select 1 from public.branch_assignments a
          where a.user_id = caller_id and a.branch_id = target_branch
            and a.assigned_at <= item.work_date
            and (a.ended_at is null or a.ended_at >= item.work_date)
        )
        or ((item.work_date + s.start_time) at time zone 'Asia/Ho_Chi_Minh') <= clock_timestamp()
      )
      and not exists (
        select 1 from public.shift_availability old
        where old.employee_id = caller_id and old.branch_id = target_branch
          and old.shift_id = item.shift_id and old.work_date = item.work_date
      )
  ) or exists (
    select 1 from jsonb_to_recordset(p_selections) as item(shift_id uuid, work_date date)
    where item.work_date >= local_today
      and not exists (
        select 1 from public.work_schedules w
        where w.employee_id = caller_id and w.work_date = item.work_date and w.status = 'SCHEDULED'
      )
      and not exists (select 1 from public.shifts s where s.id = item.shift_id and s.branch_id = target_branch)
  ) then
    raise exception 'Invalid or unavailable shift template' using errcode = '22023';
  end if;

  delete from public.shift_availability a
  where a.employee_id = caller_id and a.branch_id = target_branch
    and a.work_date between p_week and p_week + 6
    and a.work_date >= local_today
    and not exists (
      select 1 from public.work_schedules w
      where w.employee_id = caller_id and w.work_date = a.work_date and w.status = 'SCHEDULED'
    );

  insert into public.shift_availability (employee_id, branch_id, shift_id, work_date)
  select caller_id, target_branch, item.shift_id, item.work_date
  from jsonb_to_recordset(p_selections) as item(shift_id uuid, work_date date)
  where item.work_date >= local_today
    and not exists (
      select 1 from public.work_schedules w
      where w.employee_id = caller_id and w.work_date = item.work_date and w.status = 'SCHEDULED'
    )
  on conflict (employee_id, shift_id, work_date) do nothing;

  get diagnostics saved_count = row_count;
  return saved_count;
end;
$$;

revoke all on function public.phase3_save_shift_availability(date, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.phase3_save_shift_availability(date, jsonb) to authenticated;

commit;
