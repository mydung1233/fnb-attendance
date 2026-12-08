begin;

alter table public.employee_requests
  drop constraint employee_requests_counterpart_check,
  add constraint employee_requests_counterpart_check check (
    (kind = 'LEAVE' or (kind in ('EXCHANGE','REPLACEMENT')) = (counterpart_id is not null))
    and (counterpart_id is null or counterpart_id <> employee_id)
    and (kind = 'EXCHANGE') = (counterpart_schedule_id is not null)
    and (kind = 'RESCHEDULE') = (proposed_shift_id is not null)
    and (counterpart_accepted is null) = (counterpart_responded_at is null)
    and (counterpart_accepted is null or counterpart_id is not null)),
  add column attachment_path text unique,
  add constraint employee_requests_attachment_check check (
    attachment_path is null or (kind in ('LEAVE','LATE','EARLY','TEMPORARY_LEAVE','ADJUSTMENT')
      and split_part(attachment_path,'/',1) = employee_id::text));

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('request-attachments','request-attachments',false,6291456,array['image/jpeg','image/png','image/webp']);

create policy request_attachment_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'request-attachments'
  and split_part(name,'/',1) = auth.uid()::text
  and name ~ '^[0-9a-f-]+/[0-9a-z-]+$');

-- The linked request is itself subject to request RLS.
create policy request_attachment_read on storage.objects for select to authenticated using (
  bucket_id = 'request-attachments' and exists (
    select from public.employee_requests r where r.attachment_path = storage.objects.name));

create or replace function public.employee_shift_request_options(p_schedule uuid)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare s public.work_schedules%rowtype;
begin
  select * into s from public.work_schedules where id = p_schedule and employee_id = auth.uid();
  if not found or not private.employee_shift_eligible(s.employee_id, s.branch_id) then
    raise exception 'REQUEST_FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'employees', coalesce((select jsonb_agg(jsonb_build_object('id', e.user_id, 'label', coalesce(nullif(p.full_name,''),e.employee_code))
      order by p.full_name, e.employee_code) from public.employees e join public.profiles p on p.id = e.user_id
      where e.user_id <> s.employee_id and private.employee_shift_eligible(e.user_id,s.branch_id)
        and not exists (select from public.work_schedules busy where busy.employee_id = e.user_id
          and busy.status = 'SCHEDULED' and busy.scheduled_start_at < s.scheduled_end_at
          and busy.scheduled_end_at > s.scheduled_start_at)), '[]'::jsonb),
    'exchanges', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'label',
      concat_ws(' · ', coalesce(nullif(p.full_name,''),e.employee_code), w.work_date, w.shift_name_snapshot,
        to_char(w.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh','HH24:MI') || '–' ||
        to_char(w.scheduled_end_at at time zone 'Asia/Ho_Chi_Minh','HH24:MI')),
      'date', w.work_date, 'shiftId', w.shift_id,
      'shiftLabel', w.shift_name_snapshot || ' · ' ||
        to_char(w.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh','HH24:MI') || '–' ||
        to_char(w.scheduled_end_at at time zone 'Asia/Ho_Chi_Minh','HH24:MI'),
      'employeeLabel', coalesce(nullif(p.full_name,''),e.employee_code))
        order by w.scheduled_start_at,w.id)
      from public.work_schedules w join public.profiles p on p.id = w.employee_id
      join public.employees e on e.user_id = w.employee_id
      where w.employee_id <> s.employee_id and w.branch_id = s.branch_id and w.status = 'SCHEDULED'
        and w.scheduled_start_at > now() and w.work_date between s.work_date - 7 and s.work_date + 7
        and private.employee_shift_eligible(w.employee_id,w.branch_id)
        and not exists (select from public.work_schedules busy where busy.status = 'SCHEDULED' and (
          (busy.employee_id = s.employee_id and busy.id <> s.id
            and busy.scheduled_start_at < w.scheduled_end_at and busy.scheduled_end_at > w.scheduled_start_at)
          or (busy.employee_id = w.employee_id and busy.id <> w.id
            and busy.scheduled_start_at < s.scheduled_end_at and busy.scheduled_end_at > s.scheduled_start_at)))), '[]'::jsonb),
    'shifts', coalesce((select jsonb_agg(jsonb_build_object('id',t.id, 'label',
      t.name || ' · ' || to_char(t.start_time,'HH24:MI') || '–' || to_char(t.end_time,'HH24:MI')) order by t.start_time,t.id)
      from public.shifts t where t.branch_id = s.branch_id and t.id <> s.shift_id and t.is_active
        and (s.work_date + t.start_time) at time zone 'Asia/Ho_Chi_Minh' > now()
        and not exists (select from public.work_schedules busy where busy.employee_id = s.employee_id
          and busy.status = 'SCHEDULED' and busy.id <> s.id
          and busy.scheduled_end_at > ((s.work_date + t.start_time) at time zone 'Asia/Ho_Chi_Minh')
          and busy.scheduled_start_at < (((s.work_date + case when t.end_time < t.start_time then 1 else 0 end)
            + t.end_time) at time zone 'Asia/Ho_Chi_Minh'))), '[]'::jsonb));
end;
$$;

create or replace function public.employee_shift_request_create(p_schedule uuid, p_kind text, p_reason text,
  p_in timestamptz, p_out timestamptz, p_counterpart uuid, p_counterpart_schedule uuid, p_shift uuid)
returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid();
  s public.work_schedules%rowtype;
  other public.work_schedules%rowtype;
  template public.shifts%rowtype;
  request_id uuid;
begin
  if p_kind is null or (p_kind = 'EXCHANGE') <> (p_counterpart_schedule is not null)
    or (p_kind = 'REPLACEMENT' and p_counterpart is null)
    or (p_kind not in ('LEAVE','REPLACEMENT') and p_counterpart is not null)
    or (p_kind = 'RESCHEDULE') <> (p_shift is not null) then
    raise exception 'REQUEST_WINDOW' using errcode = '22023';
  end if;
  -- Branch and employee identity are rechecked after taking the standard scheduling locks.
  select * into s from public.work_schedules where id = p_schedule and employee_id = actor;
  if not found then raise exception 'REQUEST_FORBIDDEN' using errcode = '42501'; end if;
  if p_kind = 'EXCHANGE' then
    select * into other from public.work_schedules where id = p_counterpart_schedule and branch_id = s.branch_id;
    p_counterpart := other.employee_id;
  end if;
  perform public.phase3_lock_mutation(array[actor,p_counterpart], array[s.branch_id]);
  perform 1 from public.work_schedules where id in (p_schedule,p_counterpart_schedule) order by id for update;
  select * into s from public.work_schedules where id = p_schedule and employee_id = actor and branch_id = s.branch_id;
  if not found or not private.employee_shift_eligible(actor, s.branch_id) then
    raise exception 'REQUEST_FORBIDDEN' using errcode = '42501';
  end if;
  perform private.employee_request_validate_window(s, p_kind, p_in, p_out, clock_timestamp());
  if exists (select from public.employee_requests r where r.schedule_id = s.id and r.kind = 'LEAVE' and r.status = 'APPROVED') then
    raise exception 'SCHEDULE_CHANGED' using errcode = '22023';
  end if;
  if (p_kind = 'EXCHANGE' or p_counterpart is not null) and
    (p_counterpart is not distinct from actor or not private.employee_shift_eligible(p_counterpart,s.branch_id)) then
    raise exception 'INVALID_COUNTERPART' using errcode = '22023';
  end if;
  if p_kind = 'EXCHANGE' then
    select * into other from public.work_schedules where id = p_counterpart_schedule
      and branch_id = s.branch_id and employee_id = p_counterpart
      and work_date between s.work_date - 7 and s.work_date + 7;
    perform private.employee_request_validate_window(other, p_kind, null, null, clock_timestamp());
  elsif p_kind = 'RESCHEDULE' then
    select t.* into template from public.shifts t where t.id = p_shift and t.id <> s.shift_id
      and t.branch_id = s.branch_id and t.is_active
      and (s.work_date + t.start_time) at time zone 'Asia/Ho_Chi_Minh' > clock_timestamp() for share;
    if not found then raise exception 'REQUEST_WINDOW' using errcode = '22023'; end if;
  end if;
  insert into public.employee_requests(schedule_id,employee_id,branch_id,kind,reason,proposed_in,proposed_out,
    counterpart_id,counterpart_schedule_id,proposed_shift_id,schedule_version,counterpart_version,proposed_shift_version,
    schedule_label,counterpart_label,proposed_shift_label,requester_name,counterpart_name)
  values (s.id,actor,s.branch_id,p_kind,btrim(p_reason),p_in,p_out,p_counterpart,p_counterpart_schedule,p_shift,s.updated_at,
    other.updated_at,template.updated_at,
    s.shift_name_snapshot || ' · ' || to_char(s.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI')
      || ' → ' || to_char(s.scheduled_end_at at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI'),
    case when other.id is not null then
      other.shift_name_snapshot || ' · ' || to_char(other.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI')
        || ' → ' || to_char(other.scheduled_end_at at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI')
    end,
    case when template.id is not null then template.name || ' · ' || to_char(template.start_time,'HH24:MI')
      || '–' || to_char(template.end_time,'HH24:MI') end,
    (select coalesce(nullif(p.full_name,''),e.employee_code) from public.profiles p join public.employees e on e.user_id=p.id where p.id=actor),
    (select coalesce(nullif(p.full_name,''),e.employee_code) from public.profiles p join public.employees e on e.user_id=p.id where p.id=p_counterpart))
  returning id into request_id;
  return request_id;
end;
$$;

create or replace function public.employee_request_decide(p_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid();
  r public.employee_requests%rowtype;
  s public.work_schedules%rowtype;
  other public.work_schedules%rowtype;
  new_schedule uuid;
  swapped_schedule uuid;
  decision_at timestamptz;
begin
  select * into r from public.employee_requests where id = p_id;
  if not found or actor is null or p_approve is null or actor in (r.employee_id,coalesce(r.counterpart_id,r.employee_id))
    or not public.phase3_can_manage_branch(r.branch_id) then raise exception 'REQUEST_FORBIDDEN' using errcode = '42501'; end if;
  if p_approve then
    perform public.phase3_lock_mutation(array[r.employee_id,r.counterpart_id],array[r.branch_id]);
    perform 1 from public.work_schedules where id in (r.schedule_id,r.counterpart_schedule_id) order by id for update;
  end if;
  select * into strict r from public.employee_requests where id = p_id for update;
  if not public.phase3_can_manage_branch(r.branch_id) then raise exception 'REQUEST_FORBIDDEN' using errcode = '42501'; end if;
  if r.status <> 'PENDING' then raise exception 'REQUEST_ALREADY_DECIDED' using errcode = '40001'; end if;
  decision_at := clock_timestamp();
  if p_approve then
    if r.counterpart_id is not null and r.counterpart_accepted is distinct from true then
      raise exception 'COUNTERPART_REQUIRED' using errcode = '22023';
    end if;
    select * into strict s from public.work_schedules where id = r.schedule_id;
    if (r.schedule_version is not null and s.updated_at <> r.schedule_version)
      or not private.employee_shift_eligible(r.employee_id,r.branch_id)
      or exists (select from public.employee_requests a where a.status = 'APPROVED' and a.kind = 'LEAVE'
        and a.schedule_id in (r.schedule_id,r.counterpart_schedule_id))
      then raise exception 'SCHEDULE_CHANGED' using errcode = '22023'; end if;
    perform private.employee_request_validate_window(s,r.kind,r.proposed_in,r.proposed_out,decision_at,true);

    if r.kind = 'LEAVE' and r.counterpart_id is null then
      perform public.phase3_work_schedule_cancel(s.id,'Nghỉ ca theo yêu cầu đã duyệt');
    elsif r.kind = 'RESCHEDULE' then
      perform 1 from public.shifts where id = r.proposed_shift_id and updated_at = r.proposed_shift_version for share;
      if not found then raise exception 'SCHEDULE_CHANGED' using errcode = '22023'; end if;
      perform public.phase3_work_schedule_update(s.id,s.employee_id,s.branch_id,r.proposed_shift_id,s.work_date,s.note);
      update public.work_schedules set assignment_request_id = r.id where id = s.id;
    elsif r.kind in ('EXCHANGE','REPLACEMENT','LEAVE') then
      if not private.employee_shift_eligible(r.counterpart_id,r.branch_id) then
        raise exception 'INVALID_COUNTERPART' using errcode = '22023';
      end if;
      if r.kind = 'EXCHANGE' then
        select * into strict other from public.work_schedules where id = r.counterpart_schedule_id;
        if other.updated_at is distinct from r.counterpart_version then raise exception 'SCHEDULE_CHANGED' using errcode = '22023'; end if;
        perform private.employee_request_validate_window(other,r.kind,null,null,decision_at,true);
        perform public.phase3_work_schedule_cancel(other.id,'Đổi ca theo yêu cầu đã duyệt');
      end if;
      perform public.phase3_work_schedule_cancel(s.id, case when r.kind = 'LEAVE'
        then 'Nghỉ ca theo yêu cầu đã duyệt' else 'Chuyển ca theo yêu cầu đã duyệt' end);
      -- The existing exclusion constraint validates both insertions in this transaction.
      insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
        shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot,note,assignment_request_id)
      values (r.counterpart_id,s.branch_id,s.shift_id,s.work_date,s.scheduled_start_at,s.scheduled_end_at,
        s.shift_code_snapshot,s.shift_name_snapshot,s.break_minutes_snapshot,s.note,r.id) returning id into new_schedule;
      update public.shift_tasks set schedule_id = new_schedule where schedule_id = s.id;
      if r.kind = 'EXCHANGE' then
        insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
          shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot,note,assignment_request_id)
        values (r.employee_id,other.branch_id,other.shift_id,other.work_date,other.scheduled_start_at,other.scheduled_end_at,
          other.shift_code_snapshot,other.shift_name_snapshot,other.break_minutes_snapshot,other.note,r.id) returning id into swapped_schedule;
        update public.shift_tasks set schedule_id = swapped_schedule where schedule_id = other.id;
      end if;
    end if;
  end if;
  update public.employee_requests set status = case when p_approve then 'APPROVED' else 'REJECTED' end,
    decided_at = decision_at, decided_by = actor where id = r.id;
end;
$$;

-- Link the already uploaded object in the same transaction as request creation.
create function public.employee_shift_request_create(p_schedule uuid, p_kind text, p_reason text,
  p_in timestamptz, p_out timestamptz, p_counterpart uuid, p_counterpart_schedule uuid, p_shift uuid,
  p_attachment text)
returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare request_id uuid;
begin
  if p_attachment is null or split_part(p_attachment,'/',1) is distinct from auth.uid()::text
    or not exists (select from storage.objects o where o.bucket_id = 'request-attachments' and o.name = p_attachment)
    then raise exception 'INVALID_ATTACHMENT' using errcode = '22023'; end if;
  request_id := public.employee_shift_request_create(
    p_schedule,p_kind,p_reason,p_in,p_out,p_counterpart,p_counterpart_schedule,p_shift);
  update public.employee_requests set attachment_path = p_attachment where id = request_id;
  return request_id;
end;
$$;

revoke all on function public.employee_shift_request_create(uuid,text,text,timestamptz,timestamptz,uuid,uuid,uuid,text)
  from public, anon, authenticated, service_role;
grant execute on function public.employee_shift_request_create(uuid,text,text,timestamptz,timestamptz,uuid,uuid,uuid,text)
  to authenticated;

commit;
