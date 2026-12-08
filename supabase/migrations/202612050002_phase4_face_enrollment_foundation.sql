-- Local foundation. Apply only after the preceding disabled attendance boundary is approved.
-- No client or service-role template writer. Provision a dedicated login separately.
create schema biometric_private;
revoke all on schema biometric_private from public, anon, authenticated, service_role;

create table biometric_private.face_enrollments (
  employee_id uuid primary key references public.employees(user_id) on delete cascade,
  template real[] not null,
  model text not null check (model = 'Facenet512'),
  detector text not null check (detector in ('yunet', 'opencv')),
  preprocessing_version text not null check (preprocessing_version = 'deepface-0.0.103-align-base-v1'),
  consent_version text not null check (pg_catalog.length(pg_catalog.btrim(consent_version)) > 0),
  consented_at timestamptz not null,
  created_at timestamptz not null default pg_catalog.now(),
  check (consented_at <= created_at),
  check (
    pg_catalog.array_ndims(template) = 1
    and pg_catalog.array_lower(template, 1) = 1
    and pg_catalog.cardinality(template) = 512
    and pg_catalog.array_position(template, null::real) is null
    and pg_catalog.array_position(template, 'NaN'::real) is null
    and pg_catalog.array_position(template, 'Infinity'::real) is null
    and pg_catalog.array_position(template, '-Infinity'::real) is null
  )
);

alter table biometric_private.face_enrollments enable row level security;
revoke all on table biometric_private.face_enrollments from public, anon, authenticated, service_role;

create table biometric_private.enrollment_revisions (
  employee_id uuid primary key references public.employees(user_id) on delete cascade,
  revision bigint not null
);
alter table biometric_private.enrollment_revisions enable row level security;
revoke all on table biometric_private.enrollment_revisions from public, anon, authenticated, service_role;

create function public.my_face_enrollment_status()
returns text
language sql stable security definer
set search_path = ''
as $$
  select case when exists (
    select 1
    from biometric_private.face_enrollments as enrollment
    join public.employees as employee on employee.user_id = enrollment.employee_id
    join public.profiles as profile on profile.id = employee.user_id
    where enrollment.employee_id = auth.uid()
      and employee.is_active
      and profile.role in ('EMPLOYEE', 'MANAGER')
  ) then 'ACTIVE' else 'NOT_ENROLLED' end;
$$;

-- Deleting the active template revokes enrollment immediately. This remains available
-- to its owner even if their employee record is inactive or their role has changed.
create function public.delete_my_face_enrollment()
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('face-enrollment:' || actor::text, 0));
  insert into biometric_private.enrollment_revisions as revisions (employee_id, revision)
    select employee.user_id, 1 from public.employees as employee where employee.user_id = actor for key share
  on conflict (employee_id) do update set revision = revisions.revision + 1;
  delete from biometric_private.face_enrollments as enrollment where enrollment.employee_id = actor;
end;
$$;

revoke all on function public.my_face_enrollment_status(), public.delete_my_face_enrollment()
  from public, anon, authenticated, service_role;
grant execute on function public.my_face_enrollment_status(), public.delete_my_face_enrollment()
  to authenticated;

create role face_enrollment_executor nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
grant usage on schema biometric_private to face_enrollment_executor;

create function biometric_private.enrollment_state(p_actor uuid)
returns table (status text, revision bigint)
language sql stable security definer
set search_path = ''
as $$
  select case when enrollment.employee_id is null then 'NOT_ENROLLED' else 'ACTIVE' end,
    coalesce(revisions.revision, 0)
  from public.profiles as profile
  join public.employees as employee on employee.user_id = profile.id
  left join biometric_private.face_enrollments as enrollment on enrollment.employee_id = employee.user_id
  left join biometric_private.enrollment_revisions as revisions on revisions.employee_id = employee.user_id
  where profile.id = p_actor and profile.role in ('EMPLOYEE', 'MANAGER') and employee.is_active;
$$;

create function biometric_private.insert_enrollment(
  p_actor uuid, p_revision bigint, p_template real[], p_detector text
)
returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_status text;
  v_revision bigint;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('face-enrollment:' || p_actor::text, 0));
  perform 1 from public.profiles as profile
    where profile.id = p_actor and profile.role in ('EMPLOYEE', 'MANAGER') for share;
  if not found then return 'FORBIDDEN'; end if;
  perform 1 from public.employees as employee
    where employee.user_id = p_actor and employee.is_active for share;
  if not found then return 'FORBIDDEN'; end if;
  select state.status, state.revision into v_status, v_revision
    from biometric_private.enrollment_state(p_actor) as state;
  if v_status = 'ACTIVE' then return 'ALREADY_ENROLLED'; end if;
  if v_revision is distinct from p_revision then return 'ENROLLMENT_CHANGED'; end if;
  insert into biometric_private.face_enrollments
    (employee_id, template, model, detector, preprocessing_version, consent_version, consented_at)
  values (p_actor, p_template, 'Facenet512', p_detector, 'deepface-0.0.103-align-base-v1', 'face-enrollment-v1', pg_catalog.now());
  return 'ACTIVE';
end;
$$;

revoke all on function biometric_private.enrollment_state(uuid),
  biometric_private.insert_enrollment(uuid, bigint, real[], text)
  from public, anon, authenticated, service_role;
grant execute on function biometric_private.enrollment_state(uuid),
  biometric_private.insert_enrollment(uuid, bigint, real[], text) to face_enrollment_executor;
