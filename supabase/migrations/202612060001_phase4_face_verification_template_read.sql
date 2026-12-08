-- Requires the existing face enrollment schema. Apply this migration individually
-- to the authorized development database; do not push unrelated pending migrations.
begin;

create function biometric_private.read_verification_template(p_actor uuid)
returns table (template real[], model text, detector text, preprocessing_version text)
language sql stable security definer
set search_path = ''
as $$
  select enrollment.template, enrollment.model, enrollment.detector, enrollment.preprocessing_version
  from biometric_private.face_enrollments as enrollment
  join public.employees as employee on employee.user_id = enrollment.employee_id
  join public.profiles as profile on profile.id = employee.user_id
  where enrollment.employee_id = p_actor and employee.is_active
    and profile.role in ('EMPLOYEE', 'MANAGER');
$$;

revoke all on function biometric_private.read_verification_template(uuid)
  from public, anon, authenticated, service_role;
grant execute on function biometric_private.read_verification_template(uuid) to face_enrollment_executor;

commit;
