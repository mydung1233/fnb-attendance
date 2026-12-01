create type public.employment_type as enum ('FULL_TIME', 'PART_TIME');

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  branch_code text not null,
  name text not null,
  address text not null default '',
  latitude numeric(9, 6) not null,
  longitude numeric(9, 6) not null,
  attendance_radius_m integer not null default 100,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint branches_code_not_blank check (length(trim(branch_code)) between 2 and 32),
  constraint branches_name_not_blank check (length(trim(name)) between 1 and 120),
  constraint branches_latitude_valid check (latitude between -90 and 90),
  constraint branches_longitude_valid check (longitude between -180 and 180),
  constraint branches_radius_valid check (attendance_radius_m between 10 and 5000)
);

create unique index branches_code_unique on public.branches (lower(branch_code));

create table public.employees (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  employee_code text not null,
  phone text,
  employment_type public.employment_type not null,
  start_date date not null default current_date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint employees_code_not_blank check (length(trim(employee_code)) between 2 and 32),
  constraint employees_phone_reasonable check (phone is null or length(trim(phone)) between 7 and 32)
);

create unique index employees_code_unique on public.employees (lower(employee_code));
create index employees_active_index on public.employees (is_active, employment_type);

create table public.branch_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.employees(user_id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  assigned_at date not null default current_date,
  ended_at date,
  created_at timestamptz not null default now(),
  constraint branch_assignments_dates_valid check (ended_at is null or ended_at >= assigned_at)
);

create unique index branch_assignments_one_current_per_user
  on public.branch_assignments (user_id)
  where ended_at is null;
create index branch_assignments_branch_active_index
  on public.branch_assignments (branch_id, ended_at);
create index branch_assignments_user_history_index
  on public.branch_assignments (user_id, assigned_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger branches_set_updated_at
  before update on public.branches
  for each row execute procedure public.set_updated_at();
create trigger employees_set_updated_at
  before update on public.employees
  for each row execute procedure public.set_updated_at();

create or replace function public.has_active_branch_assignment(
  requested_user_id uuid,
  requested_branch_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.branch_assignments
    where user_id = auth.uid()
      and requested_user_id = auth.uid()
      and branch_id = requested_branch_id
      and ended_at is null
  );
$$;

create or replace function public.has_manager_scope(
  requested_manager_id uuid,
  requested_employee_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.branch_assignments manager_assignment
    join public.branch_assignments employee_assignment
      on employee_assignment.branch_id = manager_assignment.branch_id
     and employee_assignment.ended_at is null
    where requested_manager_id = auth.uid()
      and manager_assignment.user_id = auth.uid()
      and manager_assignment.ended_at is null
      and employee_assignment.user_id = requested_employee_id
  );
$$;

alter table public.branches enable row level security;
alter table public.employees enable row level security;
alter table public.branch_assignments enable row level security;

revoke all on table public.branches from anon, public;
revoke all on table public.employees from anon, public;
revoke all on table public.branch_assignments from anon, public;
grant select, insert, update on table public.branches to authenticated;
grant select, insert, update on table public.employees to authenticated;
grant select on table public.branch_assignments to authenticated;

create policy "Admins manage branches"
  on public.branches for all to authenticated
  using (public.has_role('ADMIN'))
  with check (public.has_role('ADMIN'));

create policy "Users read assigned active branches"
  on public.branches for select to authenticated
  using (
    public.has_role('ADMIN')
    or (
      is_active
      and public.has_active_branch_assignment(auth.uid(), branches.id)
    )
  );

create policy "Admins manage employees"
  on public.employees for all to authenticated
  using (public.has_role('ADMIN'))
  with check (public.has_role('ADMIN'));

create policy "Users read permitted employee rows"
  on public.employees for select to authenticated
  using (
    user_id = auth.uid()
    or public.has_role('ADMIN')
    or (public.has_role('MANAGER') and public.has_manager_scope(auth.uid(), employees.user_id))
  );

create policy "Admins manage branch assignments"
  on public.branch_assignments for all to authenticated
  using (public.has_role('ADMIN'))
  with check (public.has_role('ADMIN'));

create policy "Users read permitted assignments"
  on public.branch_assignments for select to authenticated
  using (
    user_id = auth.uid()
    or public.has_role('ADMIN')
    or (public.has_role('MANAGER') and public.has_active_branch_assignment(auth.uid(), branch_assignments.branch_id))
  );

create or replace function public.list_employee_directory(
  search_text text default null,
  branch_filter uuid default null,
  role_filter public.app_role default null,
  employment_type_filter public.employment_type default null,
  active_filter boolean default null,
  user_filter uuid default null
)
returns table (
  user_id uuid,
  email text,
  full_name text,
  role public.app_role,
  employee_code text,
  phone text,
  employment_type public.employment_type,
  start_date date,
  is_active boolean,
  branch_id uuid,
  branch_code text,
  branch_name text
)
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select p.id, u.email, p.full_name, p.role, e.employee_code, e.phone,
    e.employment_type, e.start_date, e.is_active, b.id, b.branch_code, b.name
  from public.employees e
  join public.profiles p on p.id = e.user_id
  join auth.users u on u.id = e.user_id
  left join public.branch_assignments current_assignment
    on current_assignment.user_id = e.user_id and current_assignment.ended_at is null
  left join public.branches b on b.id = current_assignment.branch_id
  where (
    public.has_role('ADMIN')
    or p.id = auth.uid()
    or (
      public.has_role('MANAGER')
      and exists (
        select 1 from public.branch_assignments manager_assignment
        where manager_assignment.user_id = auth.uid()
          and manager_assignment.branch_id = current_assignment.branch_id
          and manager_assignment.ended_at is null
      )
    )
  )
  and (search_text is null or p.full_name ilike '%' || search_text || '%' or e.employee_code ilike '%' || search_text || '%')
  and (branch_filter is null or current_assignment.branch_id = branch_filter)
  and (role_filter is null or p.role = role_filter)
  and (employment_type_filter is null or e.employment_type = employment_type_filter)
  and (active_filter is null or e.is_active = active_filter)
  and (user_filter is null or e.user_id = user_filter);
$$;

create or replace function public.admin_assign_user_to_branch(
  requested_user_id uuid,
  requested_branch_id uuid
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.has_role('ADMIN') then
    raise exception 'ADMIN role required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.employees where user_id = requested_user_id and is_active) then
    raise exception 'Active employee record required' using errcode = '23514';
  end if;
  if not exists (select 1 from public.branches where id = requested_branch_id and is_active) then
    raise exception 'Active branch required' using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(requested_user_id::text, 0));
  update public.branch_assignments
    set ended_at = current_date
    where user_id = requested_user_id and ended_at is null;
  insert into public.branch_assignments (user_id, branch_id) values (requested_user_id, requested_branch_id);
end;
$$;

create or replace function public.admin_create_employee_record(
  requested_caller_id uuid,
  requested_user_id uuid,
  requested_full_name text,
  requested_role public.app_role,
  requested_employee_code text,
  requested_phone text,
  requested_employment_type public.employment_type,
  requested_start_date date,
  requested_branch_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not exists (select 1 from public.profiles where id = requested_caller_id and role = 'ADMIN') then
    raise exception 'ADMIN role required' using errcode = '42501';
  end if;
  if requested_user_id = requested_caller_id then
    raise exception 'The caller cannot create a managed record for itself' using errcode = '22023';
  end if;
  if requested_role not in ('MANAGER', 'EMPLOYEE') then
    raise exception 'Only MANAGER or EMPLOYEE may be created' using errcode = '22023';
  end if;
  if requested_branch_id is not null and not exists (select 1 from public.branches where id = requested_branch_id and is_active) then
    raise exception 'Active branch required' using errcode = '23514';
  end if;
  if not exists (select 1 from public.profiles where id = requested_user_id) then
    raise exception 'Profile row required' using errcode = '23503';
  end if;
  update public.profiles set full_name = requested_full_name, role = requested_role where id = requested_user_id;
  insert into public.employees (user_id, employee_code, phone, employment_type, start_date)
    values (requested_user_id, requested_employee_code, requested_phone, requested_employment_type, requested_start_date);
  if requested_branch_id is not null then
    insert into public.branch_assignments (user_id, branch_id) values (requested_user_id, requested_branch_id);
  end if;
end;
$$;

revoke all on function public.has_active_branch_assignment(uuid, uuid) from public, anon;
grant execute on function public.has_active_branch_assignment(uuid, uuid) to authenticated;
revoke all on function public.has_manager_scope(uuid, uuid) from public, anon;
grant execute on function public.has_manager_scope(uuid, uuid) to authenticated;
grant execute on function public.has_active_branch_assignment(uuid, uuid) to authenticated;
grant execute on function public.has_manager_scope(uuid, uuid) to authenticated;
revoke all on function public.list_employee_directory(text, uuid, public.app_role, public.employment_type, boolean, uuid) from public, anon;
grant execute on function public.list_employee_directory(text, uuid, public.app_role, public.employment_type, boolean, uuid) to authenticated;
revoke all on function public.admin_assign_user_to_branch(uuid, uuid) from public, anon;
grant execute on function public.admin_assign_user_to_branch(uuid, uuid) to authenticated;
revoke all on function public.admin_create_employee_record(uuid, uuid, text, public.app_role, text, text, public.employment_type, date, uuid) from public, anon, authenticated;
grant execute on function public.admin_create_employee_record(uuid, uuid, text, public.app_role, text, text, public.employment_type, date, uuid) to service_role;
