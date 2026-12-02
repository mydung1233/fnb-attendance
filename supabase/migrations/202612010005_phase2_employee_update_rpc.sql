-- Phase 2 employee update/deactivation RPC.
-- Local preparation only; do not apply to Production without explicit approval.

create or replace function public.admin_update_employee_record(
  requested_user_id uuid,
  requested_full_name text,
  requested_phone text,
  requested_employment_type public.employment_type,
  requested_start_date date,
  requested_is_active boolean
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

  if requested_full_name is null or length(trim(requested_full_name)) not between 1 and 120 then
    raise exception 'Full name is required and must be at most 120 characters' using errcode = '22023';
  end if;

  if requested_phone is not null and length(trim(requested_phone)) not between 7 and 32 then
    raise exception 'Invalid phone' using errcode = '22023';
  end if;

  if not exists (select 1 from public.employees where user_id = requested_user_id) then
    raise exception 'Employee record required' using errcode = '23503';
  end if;

  update public.profiles
    set full_name = trim(requested_full_name)
    where id = requested_user_id;

  update public.employees
    set phone = nullif(trim(requested_phone), ''),
        employment_type = requested_employment_type,
        start_date = requested_start_date,
        is_active = requested_is_active
    where user_id = requested_user_id;
end;
$$;

revoke all on function public.admin_update_employee_record(uuid, text, text, public.employment_type, date, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_update_employee_record(uuid, text, text, public.employment_type, date, boolean)
  to authenticated;
