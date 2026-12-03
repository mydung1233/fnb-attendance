do $guard$
begin
  if exists (select 1 from auth.users)
    or exists (select 1 from public.branches)
    or exists (select 1 from public.work_schedules)
    or exists (select 1 from public.attendance_sessions)
    or exists (select 1 from private.attendance_requests)
    or exists (select 1 from private.attendance_trusted_verifiers)
    or (select array_agg(version order by version) from private.attendance_policy_versions)
      is distinct from array[1] then
    raise exception 'NOT RUN: fixture requires a fresh migrated database with policy 1 only';
  end if;
end
$guard$;
