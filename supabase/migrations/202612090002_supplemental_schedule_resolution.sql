begin;

alter table public.employee_requests
  add column schedule_candidates jsonb,
  drop constraint employee_request_supplemental_check,
  add constraint employee_request_supplemental_check check (
    (supplemental_type is null and schedule_id is not null and schedule_candidates is null)
    or (kind = 'ADJUSTMENT' and work_date is not null and supplemental_type is not null
      and supplemental_type in ('MISSING_IN','MISSING_OUT','MISSING_BOTH','CORRECTION','OVERTIME','UNASSIGNED')
      and (schedule_id is null or supplemental_type <> 'UNASSIGNED')
      and (schedule_candidates is null or (schedule_id is null and status <> 'APPROVED'
        and jsonb_typeof(schedule_candidates) = 'array' and jsonb_array_length(schedule_candidates) > 1))
      and (supplemental_type <> 'MISSING_OUT' or schedule_id is not null or schedule_candidates is not null))),
  drop constraint employee_requests_times_check,
  add constraint employee_requests_times_check check (
    (kind in ('LEAVE','EXCHANGE','REPLACEMENT','RESCHEDULE') and proposed_in is null and proposed_out is null)
    or (kind = 'LATE' and proposed_in is not null and isfinite(proposed_in) and proposed_out is null)
    or (kind = 'EARLY' and proposed_out is not null and isfinite(proposed_out) and proposed_in is null)
    or (kind in ('ADJUSTMENT','TEMPORARY_LEAVE') and proposed_in is not null and proposed_out is not null
      and isfinite(proposed_in) and isfinite(proposed_out) and proposed_in < proposed_out)
    or (kind = 'ADJUSTMENT' and supplemental_type is not distinct from 'MISSING_OUT'
      and schedule_candidates is not null and proposed_in is null and proposed_out is not null and isfinite(proposed_out)));

-- Pending ambiguous requests do not credit any hours. Apply the existing overlap
-- guard after a reviewer binds a schedule and the request moves to APPROVED.
create or replace function private.guard_supplemental_overlap()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if new.schedule_candidates is not null then
    if new.status = 'APPROVED' then
      raise exception 'SUPPLEMENTAL_SCHEDULE_REQUIRED' using errcode = '22023';
    end if;
    return new;
  end if;
  if new.kind = 'ADJUSTMENT' and new.status in ('PENDING','APPROVED') and (new.supplemental_type is not null or exists (
    select from public.employee_requests a where a.employee_id = new.employee_id
      and a.supplemental_type is not null and a.status in ('PENDING','APPROVED')
      and a.proposed_in < new.proposed_out and a.proposed_out > new.proposed_in
  )) then perform private.validate_supplemental_overlap(new); end if;
  return new;
end;
$$;

create function private.supplemental_schedule_candidates(p_employee uuid, p_branch uuid, p_date date,
  p_type text, p_in timestamptz, p_out timestamptz)
returns jsonb language sql stable set search_path = pg_catalog as $$
  with matches as (
    select w.id, w.shift_name_snapshot, w.scheduled_start_at, w.scheduled_end_at,
      a.checked_in_at, a.checked_out_at,
      case when p_type <> 'OVERTIME' and coalesce(p_in,a.checked_in_at) < w.scheduled_end_at
        and p_out > w.scheduled_start_at then 0 else 1 end as proximity
    from public.work_schedules w
    left join public.attendance_sessions a on a.schedule_id=w.id
    where w.employee_id=p_employee and w.branch_id=p_branch and w.work_date=p_date
      and w.status='SCHEDULED' and w.scheduled_end_at <= now()
      and not exists (select from public.employee_requests l where l.schedule_id=w.id and l.kind='LEAVE' and l.status='APPROVED')
      and case when p_type='OVERTIME' then
          (p_out <= w.scheduled_start_at or p_in >= w.scheduled_end_at)
          and p_in >= w.scheduled_start_at - interval '24 hours' and p_out <= w.scheduled_end_at + interval '24 hours'
        else
          coalesce(p_in,a.checked_in_at) >= w.scheduled_start_at - interval '2 hours'
          and p_out <= w.scheduled_end_at + interval '2 hours' and coalesce(p_in,a.checked_in_at) < p_out
          and p_out-coalesce(p_in,a.checked_in_at) <= interval '24 hours'
          and case p_type
            when 'MISSING_OUT' then a.checked_in_at is not null and a.checked_out_at is null
            when 'MISSING_IN' then a.checked_in_at is null and a.checked_out_at is null
            when 'MISSING_BOTH' then a.schedule_id is null
            else true end
        end
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',shift_name_snapshot,'start',scheduled_start_at,
    'end',scheduled_end_at,'originalIn',checked_in_at,'originalOut',checked_out_at) order by scheduled_start_at,id),'[]'::jsonb)
  from matches where proximity=(select min(proximity) from matches);
$$;

alter function public.employee_supplemental_request_create(text,date,uuid,uuid,text,timestamptz,timestamptz,text)
  set schema private;
revoke all on function private.employee_supplemental_request_create(text,date,uuid,uuid,text,timestamptz,timestamptz,text)
  from public,anon,authenticated,service_role;

create function public.employee_supplemental_request_create(p_type text, p_date date, p_schedule uuid,
  p_branch uuid, p_reason text, p_in timestamptz, p_out timestamptz, p_attachment text)
returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid();
  schedule_branch uuid;
  candidates jsonb;
  request_id uuid;
begin
  if p_schedule is not null then
    select branch_id into schedule_branch from public.work_schedules where id=p_schedule and employee_id=actor;
    if not found or (p_branch is not null and p_branch <> schedule_branch) then
      raise exception 'REQUEST_FORBIDDEN' using errcode='42501';
    end if;
    return private.employee_supplemental_request_create(p_type,p_date,p_schedule,p_branch,p_reason,p_in,p_out,p_attachment);
  end if;
  if p_type='UNASSIGNED' then
    return private.employee_supplemental_request_create(p_type,p_date,null,p_branch,p_reason,p_in,p_out,p_attachment);
  end if;
  if actor is null or p_branch is null or not exists (
    select from public.profiles where id=actor and role in ('EMPLOYEE','MANAGER')
  ) then raise exception 'REQUEST_FORBIDDEN' using errcode='42501'; end if;
  if p_type is null or p_type not in ('MISSING_IN','MISSING_OUT','MISSING_BOTH','CORRECTION','OVERTIME')
    or p_date is null or not isfinite(p_date) or coalesce(char_length(btrim(p_reason)),0) not between 1 and 500
    or p_out is null or not isfinite(p_out) or p_out > clock_timestamp()
    or (p_type='MISSING_OUT') <> (p_in is null)
    or (p_in is not null and (not isfinite(p_in) or p_in >= p_out or p_out-p_in > interval '24 hours')) then
    raise exception 'REQUEST_WINDOW' using errcode='22023';
  end if;
  perform public.phase3_lock_mutation(array[actor],array[p_branch]);
  if not private.employee_shift_eligible(actor,p_branch) or not exists (
    select from public.employees e join public.branch_assignments b on b.user_id=e.user_id
    where e.user_id=actor and e.start_date<=p_date and b.branch_id=p_branch and b.assigned_at<=p_date and b.ended_at is null
  ) then raise exception 'REQUEST_FORBIDDEN' using errcode='42501'; end if;
  candidates := private.supplemental_schedule_candidates(actor,p_branch,p_date,p_type,p_in,p_out);
  if jsonb_array_length(candidates)=1 then
    return private.employee_supplemental_request_create(p_type,p_date,(candidates->0->>'id')::uuid,
      p_branch,p_reason,p_in,p_out,p_attachment);
  elsif jsonb_array_length(candidates)=0 then
    if p_type='MISSING_OUT' then raise exception 'SUPPLEMENTAL_ORIGINAL_MISSING' using errcode='22023'; end if;
    request_id := private.employee_supplemental_request_create('UNASSIGNED',p_date,null,p_branch,p_reason,p_in,p_out,p_attachment);
    update public.employee_requests set supplemental_type=p_type where id=request_id;
    return request_id;
  end if;
  if exists (select from public.employee_requests r where r.employee_id=actor and r.branch_id=p_branch
    and r.work_date=p_date and r.supplemental_type=p_type and r.status='PENDING'
    and r.proposed_in is not distinct from p_in and r.proposed_out=p_out)
  then raise exception 'SUPPLEMENTAL_DUPLICATE' using errcode='23505'; end if;
  if p_attachment is not null and (split_part(p_attachment,'/',1) is distinct from actor::text
    or not exists (select from storage.objects where bucket_id='request-attachments' and name=p_attachment)) then
    raise exception 'INVALID_ATTACHMENT' using errcode='22023';
  end if;
  insert into public.employee_requests(employee_id,branch_id,kind,reason,proposed_in,proposed_out,requester_name,
    attachment_path,supplemental_type,work_date,requester_role,schedule_candidates)
  select actor,p_branch,'ADJUSTMENT',btrim(p_reason),p_in,p_out,full_name,p_attachment,p_type,p_date,role::text,candidates
  from public.profiles where id=actor returning id into request_id;
  return request_id;
end;
$$;

create function public.employee_request_decide(p_id uuid, p_approve boolean, p_note text, p_schedule uuid)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid();
  r public.employee_requests%rowtype;
  s public.work_schedules%rowtype;
  a public.attendance_sessions%rowtype;
  candidates jsonb;
  chosen jsonb;
  effective_in timestamptz;
begin
  select * into r from public.employee_requests where id=p_id;
  if not found or actor is null or actor=r.employee_id or actor=r.counterpart_id or p_approve is not true
    or not public.phase3_can_manage_branch(r.branch_id)
    or (exists (select from public.profiles where id=r.employee_id and role='MANAGER') and not public.phase3_is_admin())
    then raise exception 'REQUEST_FORBIDDEN' using errcode='42501'; end if;
  perform public.phase3_lock_mutation(array[r.employee_id],array[r.branch_id]);
  select * into strict r from public.employee_requests where id=p_id for update;
  if r.status <> 'PENDING' then raise exception 'REQUEST_ALREADY_DECIDED' using errcode='40001'; end if;
  select c into chosen from jsonb_array_elements(r.schedule_candidates) c where c->>'id'=p_schedule::text;
  if chosen is null then raise exception 'SUPPLEMENTAL_SCHEDULE_REQUIRED' using errcode='22023'; end if;
  candidates := private.supplemental_schedule_candidates(r.employee_id,r.branch_id,r.work_date,
    r.supplemental_type,r.proposed_in,r.proposed_out);
  if not exists (select from jsonb_array_elements(candidates) c where c=chosen) then
    raise exception 'SCHEDULE_CHANGED' using errcode='22023';
  end if;
  select * into strict s from public.work_schedules where id=p_schedule for update;
  select * into a from public.attendance_sessions where schedule_id=p_schedule;
  effective_in := coalesce(r.proposed_in,a.checked_in_at);
  if effective_in is null or r.proposed_out-effective_in > interval '24 hours' then
    raise exception 'REQUEST_WINDOW' using errcode='22023';
  end if;
  update public.employee_requests set schedule_id=s.id, schedule_candidates=null, schedule_version=s.updated_at,
    department_id_snapshot=s.department_id_snapshot, original_in=a.checked_in_at, original_out=a.checked_out_at,
    proposed_in=effective_in,
    schedule_label=concat(s.shift_name_snapshot,' · ',
      to_char(s.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI'),' → ',
      to_char(s.scheduled_end_at at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI'))
    where id=p_id;
  perform public.employee_request_decide(p_id,true,p_note);
end;
$$;

create function public.employee_supplemental_checkout_options(p_date date,p_branch uuid,p_out timestamptz)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare actor uuid := auth.uid();
begin
  if actor is null or p_branch is null or not private.employee_shift_eligible(actor,p_branch)
    or not exists (select from public.branch_assignments where user_id=actor and branch_id=p_branch
      and assigned_at<=p_date and ended_at is null) then
    raise exception 'REQUEST_FORBIDDEN' using errcode='42501';
  end if;
  return private.supplemental_schedule_candidates(actor,p_branch,p_date,'MISSING_OUT',null,p_out);
end;
$$;

revoke all on function private.supplemental_schedule_candidates(uuid,uuid,date,text,timestamptz,timestamptz),
  public.employee_supplemental_request_create(text,date,uuid,uuid,text,timestamptz,timestamptz,text),
  public.employee_request_decide(uuid,boolean,text,uuid),
  public.employee_supplemental_checkout_options(date,uuid,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.employee_supplemental_request_create(text,date,uuid,uuid,text,timestamptz,timestamptz,text),
  public.employee_request_decide(uuid,boolean,text,uuid),public.employee_supplemental_checkout_options(date,uuid,timestamptz) to authenticated;

commit;
