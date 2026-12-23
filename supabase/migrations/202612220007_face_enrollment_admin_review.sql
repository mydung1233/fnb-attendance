begin;

create table biometric_private.face_enrollment_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(user_id) on delete cascade,
  template real[],
  model text not null check (model = 'Facenet512'),
  detector text not null check (detector in ('yunet', 'opencv')),
  preprocessing_version text not null check (preprocessing_version = 'deepface-0.0.103-align-base-v1'),
  photo_path text,
  photo_sha256 bytea,
  status text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  rejection_reason text,
  requested_at timestamptz not null default pg_catalog.clock_timestamp(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id),
  check (
    (status = 'PENDING' and template is not null and photo_path is not null
      and reviewed_at is null and reviewed_by is null and rejection_reason is null)
    or (status = 'APPROVED' and template is null and reviewed_at is not null
      and reviewed_by is not null and rejection_reason is null)
    or (status = 'REJECTED' and template is null and reviewed_at is not null
      and reviewed_by is not null and rejection_reason is not null
      and pg_catalog.length(pg_catalog.btrim(rejection_reason)) between 1 and 500)
  ),
  check (
    template is null or (
      pg_catalog.array_ndims(template) = 1
      and pg_catalog.array_lower(template, 1) = 1
      and pg_catalog.cardinality(template) = 512
      and pg_catalog.array_position(template, null::real) is null
      and pg_catalog.array_position(template, 'NaN'::real) is null
      and pg_catalog.array_position(template, 'Infinity'::real) is null
      and pg_catalog.array_position(template, '-Infinity'::real) is null
    )
  ),
  check (
    photo_path is null or photo_path =
      employee_id::text || '/' || id::text || '.jpg'
      or photo_path = employee_id::text || '/' || id::text || '.png'
    ),
    check ((photo_path is null) = (photo_sha256 is null)),
    check (photo_sha256 is null or pg_catalog.octet_length(photo_sha256) = 32)
);

alter table biometric_private.face_enrollment_requests enable row level security;
revoke all on table biometric_private.face_enrollment_requests from public, anon, authenticated, service_role;
create unique index face_enrollment_one_pending_per_employee
  on biometric_private.face_enrollment_requests(employee_id) where status = 'PENDING';
create index face_enrollment_review_queue
  on biometric_private.face_enrollment_requests(requested_at, id) where status = 'PENDING';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('face-enrollment-pending', 'face-enrollment-pending', false, 10485760, array['image/jpeg', 'image/png']);

create function public.can_upload_face_enrollment_photo(p_path text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and p_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$'
    and split_part(p_path, '/', 1) = auth.uid()::text
    and exists (
      select from public.profiles p
      join public.employees e on e.user_id = p.id
      where p.id = auth.uid() and p.role in ('EMPLOYEE', 'MANAGER') and e.is_active
    )
    and not exists (
      select from biometric_private.face_enrollment_requests r where r.photo_path = p_path
    );
$$;

create function public.can_delete_unlinked_face_enrollment_photo(p_path text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and p_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$'
    and split_part(p_path, '/', 1) = auth.uid()::text
    and not exists (
      select from biometric_private.face_enrollment_requests r where r.photo_path = p_path
    );
$$;

create policy face_enrollment_photo_upload on storage.objects
  for insert to authenticated with check (
    bucket_id = 'face-enrollment-pending'
    and public.can_upload_face_enrollment_photo(name)
  );

create function public.can_read_face_enrollment_photo(p_path text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select from public.profiles p
    where p.id = auth.uid() and p.role = 'ADMIN'
      and p_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$'
  ) or (
    auth.uid() is not null
    and split_part(p_path, '/', 1) = auth.uid()::text
    and p_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$'
    and not exists (
      select from biometric_private.face_enrollment_requests r where r.photo_path = p_path
    )
  );
$$;

create function public.can_delete_face_enrollment_photo(p_path text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select from public.profiles p
    join biometric_private.face_enrollment_requests r on r.photo_path = p_path
    where p.id = auth.uid() and p.role = 'ADMIN' and r.status in ('APPROVED', 'REJECTED')
  );
$$;

create function public.can_delete_stale_face_enrollment_orphan(p_path text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select from public.profiles p
    where p.id = auth.uid() and p.role = 'ADMIN'
      and p_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$'
      and not exists (
        select from biometric_private.face_enrollment_requests r where r.photo_path = p_path
      )
  );
$$;

revoke all on function public.can_upload_face_enrollment_photo(text),
  public.can_delete_unlinked_face_enrollment_photo(text),
  public.can_read_face_enrollment_photo(text),
  public.can_delete_face_enrollment_photo(text),
  public.can_delete_stale_face_enrollment_orphan(text) from public, anon, authenticated, service_role;
grant execute on function public.can_upload_face_enrollment_photo(text),
  public.can_delete_unlinked_face_enrollment_photo(text),
  public.can_read_face_enrollment_photo(text),
  public.can_delete_face_enrollment_photo(text),
  public.can_delete_stale_face_enrollment_orphan(text) to authenticated;

create policy face_enrollment_photo_admin_read on storage.objects
  for select to authenticated using (
    bucket_id = 'face-enrollment-pending'
    and public.can_read_face_enrollment_photo(name)
  );
create policy face_enrollment_photo_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'face-enrollment-pending'
    and (
      public.can_delete_unlinked_face_enrollment_photo(name)
      or public.can_delete_face_enrollment_photo(name)
      or (
        created_at < pg_catalog.clock_timestamp() - interval '1 hour'
        and public.can_delete_stale_face_enrollment_orphan(name)
      )
    )
  );

create table public.face_enrollment_notifications (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references biometric_private.face_enrollment_requests(id) on delete cascade,
  employee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('APPROVED', 'REJECTED')),
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  read_at timestamptz
);
create index face_enrollment_notifications_inbox
  on public.face_enrollment_notifications(employee_id, created_at desc);
alter table public.face_enrollment_notifications enable row level security;
revoke all on public.face_enrollment_notifications from public, anon, authenticated, service_role;
grant select on public.face_enrollment_notifications to authenticated;
grant update (read_at) on public.face_enrollment_notifications to authenticated;
create policy own_face_enrollment_notifications_read on public.face_enrollment_notifications
  for select to authenticated using (employee_id = auth.uid());
create policy own_face_enrollment_notifications_mark_read on public.face_enrollment_notifications
  for update to authenticated using (employee_id = auth.uid()) with check (employee_id = auth.uid());

create function biometric_private.notify_face_enrollment_decision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'PENDING' and new.status in ('APPROVED', 'REJECTED') then
    insert into public.face_enrollment_notifications(request_id, employee_id, status)
    values (new.id, new.employee_id, new.status);
  end if;
  return new;
end;
$$;
create trigger face_enrollment_decision_notification
  after update of status on biometric_private.face_enrollment_requests
  for each row execute function biometric_private.notify_face_enrollment_decision();
revoke all on function biometric_private.notify_face_enrollment_decision()
  from public, anon, authenticated, service_role;

create or replace function public.my_face_enrollment_status()
returns text
language sql stable security definer
set search_path = ''
as $$
  select case
    when not exists (
      select from public.employees e
      join public.profiles p on p.id = e.user_id
      where e.user_id = auth.uid() and e.is_active and p.role in ('EMPLOYEE', 'MANAGER')
    ) then 'NOT_ENROLLED'
    when exists (
      select from biometric_private.face_enrollments f
      join public.employees e on e.user_id = f.employee_id
      join public.profiles p on p.id = e.user_id
      where f.employee_id = auth.uid() and e.is_active and p.role in ('EMPLOYEE', 'MANAGER')
    ) then 'ACTIVE'
    when exists (
      select from biometric_private.face_enrollment_requests r
      where r.employee_id = auth.uid() and r.status = 'PENDING'
    ) then 'PENDING'
    else coalesce((
      select case when r.status = 'REJECTED' then 'REJECTED' else 'NOT_ENROLLED' end
      from biometric_private.face_enrollment_requests r
      where r.employee_id = auth.uid()
      order by r.requested_at desc, r.id desc limit 1
    ), 'NOT_ENROLLED')
  end;
$$;

create function public.my_face_enrollment_decision()
returns table (status text, rejection_reason text)
language sql stable security definer
set search_path = ''
as $$
  select public.my_face_enrollment_status(),
    (select r.rejection_reason
      from biometric_private.face_enrollment_requests r
      where r.employee_id = auth.uid() and r.status = 'REJECTED'
      order by r.requested_at desc, r.id desc limit 1);
$$;

revoke all on function public.my_face_enrollment_status(),
  public.my_face_enrollment_decision() from public, anon, authenticated, service_role;
grant execute on function public.my_face_enrollment_status(),
  public.my_face_enrollment_decision() to authenticated;

create or replace function biometric_private.enrollment_state(p_actor uuid)
returns table (status text, revision bigint)
language sql stable security definer
set search_path = ''
as $$
  select case
    when enrollment.employee_id is not null then 'ACTIVE'
    when exists (
      select from biometric_private.face_enrollment_requests r
      where r.employee_id = employee.user_id and r.status = 'PENDING'
    ) then 'PENDING'
    else coalesce((
      select case when r.status = 'REJECTED' then 'REJECTED' else 'NOT_ENROLLED' end
      from biometric_private.face_enrollment_requests r
      where r.employee_id = employee.user_id
      order by r.requested_at desc, r.id desc limit 1
    ), 'NOT_ENROLLED')
  end, coalesce(revisions.revision, 0)
  from public.profiles profile
  join public.employees employee on employee.user_id = profile.id
  left join biometric_private.face_enrollments enrollment on enrollment.employee_id = employee.user_id
  left join biometric_private.enrollment_revisions revisions on revisions.employee_id = employee.user_id
  where profile.id = p_actor and profile.role in ('EMPLOYEE', 'MANAGER') and employee.is_active;
$$;

create or replace function biometric_private.active_enrollment_templates(p_actor uuid)
returns table (template real[], model text, detector text, preprocessing_version text)
language sql stable security definer
set search_path = ''
as $$
  select enrollment.template, enrollment.model, enrollment.detector, enrollment.preprocessing_version
  from biometric_private.face_enrollments enrollment
  join public.employees employee on employee.user_id = enrollment.employee_id
  join public.profiles profile on profile.id = employee.user_id
  where enrollment.employee_id <> p_actor and employee.is_active
    and profile.role in ('EMPLOYEE', 'MANAGER')
  union all
  select request.template, request.model, request.detector, request.preprocessing_version
  from biometric_private.face_enrollment_requests request
  join public.employees employee on employee.user_id = request.employee_id
  join public.profiles profile on profile.id = employee.user_id
  where request.employee_id <> p_actor and request.status = 'PENDING'
    and employee.is_active and profile.role in ('EMPLOYEE', 'MANAGER');
$$;

create function biometric_private.submit_face_enrollment(
  p_actor uuid, p_revision bigint, p_request uuid, p_template real[], p_detector text,
  p_photo_path text, p_photo_sha256 bytea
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
  perform 1 from public.profiles profile
    where profile.id = p_actor and profile.role in ('EMPLOYEE', 'MANAGER') for share;
  if not found then return 'FORBIDDEN'; end if;
  perform 1 from public.employees employee
    where employee.user_id = p_actor and employee.is_active for share;
  if not found then return 'FORBIDDEN'; end if;
  select state.status, state.revision into v_status, v_revision
    from biometric_private.enrollment_state(p_actor) state;
  if v_status = 'ACTIVE' then return 'ALREADY_ENROLLED'; end if;
  if v_status = 'PENDING' then return 'PENDING_REQUEST_EXISTS'; end if;
  if v_revision is distinct from p_revision then return 'ENROLLMENT_CHANGED'; end if;
  if p_photo_sha256 is null or pg_catalog.octet_length(p_photo_sha256) <> 32
    or p_photo_path not in (
    p_actor::text || '/' || p_request::text || '.jpg',
    p_actor::text || '/' || p_request::text || '.png'
  ) or not exists (
    select from storage.objects storage_object
    where storage_object.bucket_id = 'face-enrollment-pending' and storage_object.name = p_photo_path
  ) then
    raise exception 'ENROLLMENT_PHOTO_REQUIRED' using errcode = '23514';
  end if;
  insert into biometric_private.face_enrollment_requests
    (id, employee_id, template, model, detector, preprocessing_version, photo_path, photo_sha256)
  values (p_request, p_actor, p_template, 'Facenet512', p_detector,
          'deepface-0.0.103-align-base-v1', p_photo_path, p_photo_sha256);
  return 'PENDING';
end;
$$;

create function biometric_private.is_face_enrollment_admin(p_reviewer uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select from public.profiles where id = p_reviewer and role = 'ADMIN');
$$;

create function biometric_private.face_enrollment_review_template(p_request uuid, p_reviewer uuid)
returns table (employee_id uuid, template real[], model text, detector text, preprocessing_version text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not exists (select from public.profiles where id = p_reviewer and role = 'ADMIN') then
    raise exception 'REVIEW_FORBIDDEN' using errcode = '42501';
  end if;
  return query
    select request.employee_id, request.template, request.model, request.detector, request.preprocessing_version
    from biometric_private.face_enrollment_requests request
    join public.employees employee on employee.user_id = request.employee_id and employee.is_active
    join public.profiles profile on profile.id = employee.user_id and profile.role in ('EMPLOYEE', 'MANAGER')
    where request.id = p_request and request.status = 'PENDING';
end;
$$;

create function biometric_private.face_enrollment_review_photo(p_request uuid, p_reviewer uuid)
returns table (photo_path text, photo_sha256 bytea)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not exists (select from public.profiles where id = p_reviewer and role = 'ADMIN') then
    raise exception 'REVIEW_FORBIDDEN' using errcode = '42501';
  end if;
  return query
    select request.photo_path, request.photo_sha256
    from biometric_private.face_enrollment_requests request
    join public.employees employee on employee.user_id = request.employee_id and employee.is_active
    join public.profiles profile on profile.id = employee.user_id and profile.role in ('EMPLOYEE', 'MANAGER')
    where request.id = p_request and request.status = 'PENDING';
end;
$$;

create function biometric_private.approve_face_enrollment(p_request uuid, p_reviewer uuid)
returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  item biometric_private.face_enrollment_requests%rowtype;
begin
  if not exists (select from public.profiles where id = p_reviewer and role = 'ADMIN' for share) then
    return 'FORBIDDEN';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('face-enrollment-registry', 0));
  select request.* into item
    from biometric_private.face_enrollment_requests request
    join public.employees employee on employee.user_id = request.employee_id and employee.is_active
    join public.profiles profile on profile.id = employee.user_id and profile.role in ('EMPLOYEE', 'MANAGER')
    where request.id = p_request and request.status = 'PENDING'
    for update of request;
  if not found then return 'NOT_PENDING'; end if;
  if exists (select from biometric_private.face_enrollments where employee_id = item.employee_id) then
    return 'ALREADY_ENROLLED';
  end if;
  insert into biometric_private.face_enrollments
    (employee_id, template, model, detector, preprocessing_version, consent_version, consented_at)
  values (item.employee_id, item.template, item.model, item.detector, item.preprocessing_version,
          'face-enrollment-v1', item.requested_at);
  update biometric_private.face_enrollment_requests
    set status = 'APPROVED', template = null, reviewed_at = pg_catalog.clock_timestamp(), reviewed_by = p_reviewer
    where id = p_request;
  return 'APPROVED';
end;
$$;

create function biometric_private.reject_face_enrollment(p_request uuid, p_reviewer uuid, p_reason text)
returns text
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not exists (select from public.profiles where id = p_reviewer and role = 'ADMIN' for share) then
    return 'FORBIDDEN';
  end if;
  if p_reason is null or pg_catalog.length(pg_catalog.btrim(p_reason)) not between 1 and 500 then
    return 'INVALID_REASON';
  end if;
  update biometric_private.face_enrollment_requests
    set status = 'REJECTED', template = null, rejection_reason = pg_catalog.btrim(p_reason),
        reviewed_at = pg_catalog.clock_timestamp(), reviewed_by = p_reviewer
    where id = p_request and status = 'PENDING';
  if not found then return 'NOT_PENDING'; end if;
  return 'REJECTED';
end;
$$;

create function biometric_private.admin_face_enrollment_queue()
returns table (id uuid, employee_id uuid, employee_name text, employee_code text, requested_at timestamptz, photo_path text)
language sql stable security definer
set search_path = ''
as $$
  select request.id, request.employee_id,
    coalesce(nullif(pg_catalog.btrim(profile.full_name), ''), employee.employee_code),
    employee.employee_code, request.requested_at, request.photo_path
  from biometric_private.face_enrollment_requests request
  join public.employees employee on employee.user_id = request.employee_id
  join public.profiles profile on profile.id = employee.user_id
  where request.status = 'PENDING'
    and exists (select from public.profiles actor where actor.id = auth.uid() and actor.role = 'ADMIN')
  order by request.requested_at, request.id;
$$;

create function biometric_private.admin_face_enrollment_cleanup_path(p_request uuid, p_reviewer uuid)
returns text
language sql stable security definer
set search_path = ''
as $$
  select request.photo_path from biometric_private.face_enrollment_requests request
  where request.id = p_request and request.status in ('APPROVED', 'REJECTED')
    and exists (select from public.profiles actor where actor.id = p_reviewer and actor.role = 'ADMIN');
$$;

create function biometric_private.admin_face_enrollment_cleanup_queue()
returns table (
  id uuid, employee_name text, employee_code text, status text,
  reviewed_at timestamptz, photo_path text, is_orphan boolean
)
language sql stable security definer
set search_path = ''
as $$
  select request.id,
    coalesce(nullif(pg_catalog.btrim(profile.full_name), ''), employee.employee_code),
    employee.employee_code, request.status, request.reviewed_at, request.photo_path, false
  from biometric_private.face_enrollment_requests request
  join public.employees employee on employee.user_id = request.employee_id
  join public.profiles profile on profile.id = employee.user_id
  where request.status in ('APPROVED', 'REJECTED') and request.photo_path is not null
    and exists (select from public.profiles actor where actor.id = auth.uid() and actor.role = 'ADMIN')
  union all
  select null::uuid,
    coalesce(nullif(pg_catalog.btrim(profile.full_name), ''), split_part(object.name, '/', 1)),
    coalesce(employee.employee_code, split_part(object.name, '/', 1)),
    'ORPHAN'::text, object.created_at, object.name, true
  from storage.objects object
  left join public.employees employee
    on employee.user_id = case
      when split_part(object.name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then split_part(object.name, '/', 1)::uuid
      else null
    end
  left join public.profiles profile on profile.id = employee.user_id
  where object.bucket_id = 'face-enrollment-pending'
    and object.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$'
    and object.created_at < pg_catalog.clock_timestamp() - interval '1 hour'
    and not exists (
      select from biometric_private.face_enrollment_requests request
      where request.photo_path = object.name
    )
    and exists (select from public.profiles actor where actor.id = auth.uid() and actor.role = 'ADMIN')
  order by 5, 1 nulls last;
$$;

create function biometric_private.admin_face_enrollment_orphan_valid(p_path text, p_reviewer uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select from public.profiles actor
    join storage.objects object on object.bucket_id = 'face-enrollment-pending'
      and object.name = p_path
    where actor.id = p_reviewer and actor.role = 'ADMIN'
      and p_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$'
      and object.created_at < pg_catalog.clock_timestamp() - interval '1 hour'
      and not exists (
        select from biometric_private.face_enrollment_requests request
        where request.photo_path = p_path
      )
  );
$$;

create function biometric_private.admin_face_enrollment_orphan_absent(p_path text, p_reviewer uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select from public.profiles where id = p_reviewer and role = 'ADMIN')
    and p_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$'
    and not exists (
      select from storage.objects object
      where object.bucket_id = 'face-enrollment-pending' and object.name = p_path
    );
$$;

create function biometric_private.admin_face_enrollment_cleanup_complete(p_request uuid, p_reviewer uuid)
returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_path text;
begin
  if not exists (select from public.profiles where id = p_reviewer and role = 'ADMIN') then
    return 'FORBIDDEN';
  end if;
  select request.photo_path into v_path
  from biometric_private.face_enrollment_requests request
  where request.id = p_request and request.status in ('APPROVED', 'REJECTED')
  for update;
  if not found then return 'NOT_FOUND'; end if;
  if v_path is null then return 'ALREADY_CLEAN'; end if;
  if exists (
    select from storage.objects object
    where object.bucket_id = 'face-enrollment-pending' and object.name = v_path
  ) then
    return 'OBJECT_STILL_EXISTS';
  end if;
  update biometric_private.face_enrollment_requests
    set photo_path = null, photo_sha256 = null
    where id = p_request and status in ('APPROVED', 'REJECTED');
  return 'CLEANED';
end;
$$;

create or replace function public.delete_my_face_enrollment()
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('face-enrollment:' || actor::text, 0));
  if exists (
    select from biometric_private.face_enrollment_requests request
    where request.employee_id = actor and request.status = 'PENDING'
  ) then
    raise exception 'ENROLLMENT_REVIEW_PENDING' using errcode = '55000';
  end if;
  insert into biometric_private.enrollment_revisions as revisions (employee_id, revision)
    select employee.user_id, 1 from public.employees employee where employee.user_id = actor for key share
  on conflict (employee_id) do update set revision = revisions.revision + 1;
  delete from biometric_private.face_enrollments enrollment where enrollment.employee_id = actor;
end;
$$;
revoke all on function public.delete_my_face_enrollment() from public, anon, authenticated, service_role;
grant execute on function public.delete_my_face_enrollment() to authenticated;

revoke all on function biometric_private.submit_face_enrollment(uuid, bigint, uuid, real[], text, text, bytea),
  biometric_private.is_face_enrollment_admin(uuid),
  biometric_private.face_enrollment_review_template(uuid, uuid),
  biometric_private.face_enrollment_review_photo(uuid, uuid),
  biometric_private.approve_face_enrollment(uuid, uuid),
  biometric_private.reject_face_enrollment(uuid, uuid, text),
  biometric_private.admin_face_enrollment_queue(),
  biometric_private.admin_face_enrollment_cleanup_path(uuid, uuid),
  biometric_private.admin_face_enrollment_cleanup_queue(),
  biometric_private.admin_face_enrollment_orphan_valid(text, uuid),
  biometric_private.admin_face_enrollment_orphan_absent(text, uuid),
  biometric_private.admin_face_enrollment_cleanup_complete(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function biometric_private.enrollment_state(uuid),
  biometric_private.active_enrollment_templates(uuid),
  biometric_private.submit_face_enrollment(uuid, bigint, uuid, real[], text, text, bytea),
  biometric_private.is_face_enrollment_admin(uuid),
  biometric_private.face_enrollment_review_template(uuid, uuid),
  biometric_private.face_enrollment_review_photo(uuid, uuid),
  biometric_private.approve_face_enrollment(uuid, uuid),
  biometric_private.reject_face_enrollment(uuid, uuid, text),
  biometric_private.admin_face_enrollment_orphan_valid(text, uuid),
  biometric_private.admin_face_enrollment_orphan_absent(text, uuid),
  biometric_private.admin_face_enrollment_cleanup_path(uuid, uuid),
  biometric_private.admin_face_enrollment_cleanup_complete(uuid, uuid)
  to face_enrollment_executor;

revoke execute on function biometric_private.insert_enrollment(uuid, bigint, real[], text)
  from public, anon, authenticated, service_role, face_enrollment_executor;

create or replace function public.admin_face_enrollment_queue()
returns table (id uuid, employee_id uuid, employee_name text, employee_code text, requested_at timestamptz, photo_path text)
language sql stable security definer
set search_path = ''
as $$
  select * from biometric_private.admin_face_enrollment_queue();
$$;
revoke all on function public.admin_face_enrollment_queue() from public, anon, authenticated, service_role;
grant execute on function public.admin_face_enrollment_queue() to authenticated;

create function public.admin_face_enrollment_cleanup_queue()
returns table (
  id uuid, employee_name text, employee_code text, status text,
  reviewed_at timestamptz, photo_path text, is_orphan boolean
)
language sql stable security definer
set search_path = ''
as $$
  select * from biometric_private.admin_face_enrollment_cleanup_queue();
$$;
revoke all on function public.admin_face_enrollment_cleanup_queue() from public, anon, authenticated, service_role;
grant execute on function public.admin_face_enrollment_cleanup_queue() to authenticated;

commit;
