-- Phase 2 security correction: security-definer directory/assignment helpers
-- must not expose inactive-branch data to MANAGER sessions. This migration is
-- local only until a separately authorized staging review approves it.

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
    select 1
    from public.branch_assignments assignment
    join public.branches branch on branch.id = assignment.branch_id
    where assignment.user_id = auth.uid()
      and requested_user_id = auth.uid()
      and assignment.branch_id = requested_branch_id
      and assignment.ended_at is null
      and branch.is_active
  );
$$;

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
        select 1
        from public.branch_assignments manager_assignment
        join public.branches manager_branch on manager_branch.id = manager_assignment.branch_id
        where manager_assignment.user_id = auth.uid()
          and manager_assignment.branch_id = current_assignment.branch_id
          and manager_assignment.ended_at is null
          and manager_branch.is_active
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
    join public.branches branch on branch.id = manager_assignment.branch_id
    where requested_manager_id = auth.uid()
      and manager_assignment.user_id = auth.uid()
      and manager_assignment.ended_at is null
      and branch.is_active
      and employee_assignment.user_id = requested_employee_id
  );
$$;
