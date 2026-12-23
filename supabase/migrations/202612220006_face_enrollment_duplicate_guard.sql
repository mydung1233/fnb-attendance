begin;

create function biometric_private.lock_enrollment_registry()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('face-enrollment-registry', 0)
  );
end;
$$;

create function biometric_private.active_enrollment_templates(p_actor uuid)
returns table (template real[], model text, detector text, preprocessing_version text)
language sql
stable
security definer
set search_path = ''
as $$
  select enrollment.template, enrollment.model, enrollment.detector, enrollment.preprocessing_version
  from biometric_private.face_enrollments as enrollment
  join public.employees as employee on employee.user_id = enrollment.employee_id
  join public.profiles as profile on profile.id = employee.user_id
  where enrollment.employee_id <> p_actor
    and employee.is_active
    and profile.role in ('EMPLOYEE', 'MANAGER');
$$;

revoke all on function biometric_private.lock_enrollment_registry(),
  biometric_private.active_enrollment_templates(uuid)
  from public, anon, authenticated, service_role;
grant execute on function biometric_private.lock_enrollment_registry(),
  biometric_private.active_enrollment_templates(uuid) to face_enrollment_executor;

commit;
