begin;
set local search_path = pg_catalog;

-- 202612220006/7 enrollment and review, 202612060001 verification,
-- 202612070003 and 202612150001/2 attendance. Keep enrollment_state unchanged.
do $repair$
declare
  target_fn regprocedure;
  targets constant regprocedure[] := array[
    'biometric_private.lock_enrollment_registry()',
    'biometric_private.active_enrollment_templates(uuid)',
    'biometric_private.submit_face_enrollment(uuid,bigint,uuid,real[],text,text,bytea)',
    'biometric_private.is_face_enrollment_admin(uuid)',
    'biometric_private.face_enrollment_review_template(uuid,uuid)',
    'biometric_private.face_enrollment_review_photo(uuid,uuid)',
    'biometric_private.approve_face_enrollment(uuid,uuid)',
    'biometric_private.reject_face_enrollment(uuid,uuid,text)',
    'biometric_private.admin_face_enrollment_cleanup_path(uuid,uuid)',
    'biometric_private.admin_face_enrollment_cleanup_complete(uuid,uuid)',
    'biometric_private.admin_face_enrollment_orphan_valid(text,uuid)',
    'biometric_private.admin_face_enrollment_orphan_absent(text,uuid)',
    'biometric_private.read_verification_template(uuid)',
    'biometric_private.attendance_mvp_begin(uuid,uuid,uuid,text,bytea)',
    'biometric_private.attendance_mvp_finish(uuid,uuid,uuid,text,bytea,bigint,text,double precision,double precision,double precision,timestamptz,boolean)'
  ]::regprocedure[];
  problems text;
begin
  foreach target_fn in array targets loop
    execute format('revoke execute on function %s from public, anon, authenticated, service_role', target_fn);
    execute format('grant execute on function %s to face_enrollment_executor', target_fn);
  end loop;

  revoke execute on function biometric_private.insert_enrollment(uuid,bigint,real[],text)
    from public, anon, authenticated, service_role, face_enrollment_executor, face_enrollment_login;

  -- Effective privileges include inherited grants and PUBLIC, even without a direct ACL.
  with expected as (
    select unnest(allowed) as fn from (values (array_append(targets, 'biometric_private.enrollment_state(uuid)'::regprocedure))) as signatures(allowed)
  ), failures as (
    select r.role_name, 'missing schema usage or inheritance' as issue
    from (values ('face_enrollment_executor'), ('face_enrollment_login')) r(role_name)
    where not has_schema_privilege(r.role_name, 'biometric_private', 'USAGE')
       or not pg_has_role(r.role_name, 'face_enrollment_executor', 'USAGE')
    union all
    select r.role_name, 'missing EXECUTE on ' || e.fn::text
    from expected e cross join (values ('face_enrollment_executor'), ('face_enrollment_login')) r(role_name)
    where not has_function_privilege(r.role_name, e.fn, 'EXECUTE')
    union all
    select r.role_name, 'unexpected EXECUTE on ' || p.oid::regprocedure::text
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    cross join (values ('face_enrollment_executor'), ('face_enrollment_login')) r(role_name)
    where n.nspname in ('biometric_private', 'private', 'public')
      and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
      and (n.nspname = 'biometric_private' or has_schema_privilege(r.role_name, n.oid, 'USAGE'))
      and has_function_privilege(r.role_name, p.oid, 'EXECUTE')
      and not exists (select from expected e where e.fn = p.oid)
    union all
    select r.role_name, 'forbidden EXECUTE on ' || f.fn::text
    from (select fn from expected union all select 'biometric_private.insert_enrollment(uuid,bigint,real[],text)'::regprocedure) f
    cross join (values ('anon'), ('authenticated'), ('service_role')) r(role_name)
    where has_function_privilege(r.role_name, f.fn, 'EXECUTE')
  )
  select string_agg(role_name || ' - ' || issue, E'\n') into problems from failures;
  if problems is not null then
    raise exception 'Face enrollment privilege check failed: %', problems;
  end if;
end;
$repair$;

commit;
