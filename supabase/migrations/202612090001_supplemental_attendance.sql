begin;

alter table public.employee_requests
  alter column schedule_id drop not null,
  add column supplemental_type text,
  add column requester_role text,
  add column work_date date,
  add column department_id_snapshot uuid references public.departments(id),
  add column original_in timestamptz,
  add column original_out timestamptz,
  add column decision_note text check (char_length(decision_note) <= 500),
  add constraint employee_request_supplemental_check check (
    (supplemental_type is null and schedule_id is not null) or
    (kind = 'ADJUSTMENT' and work_date is not null and supplemental_type is not null and supplemental_type in
      ('MISSING_IN','MISSING_OUT','MISSING_BOTH','CORRECTION','OVERTIME','UNASSIGNED')
      and (schedule_id is null) = (supplemental_type = 'UNASSIGNED'))),
  add foreign key (branch_id) references public.branches(id) not valid;

drop index public.employee_requests_one_active_per_kind;
create unique index employee_requests_one_active_per_kind on public.employee_requests(schedule_id,kind)
  where status in ('PENDING','APPROVED') and supplemental_type is distinct from 'OVERTIME';
create index employee_requests_supplemental_date on public.employee_requests(work_date,employee_id,branch_id)
  where supplemental_type is not null;

create function private.validate_supplemental_overlap(r public.employee_requests)
returns void language plpgsql set search_path = pg_catalog as $$
begin
  if exists (
    select from public.employee_requests a where a.employee_id = r.employee_id and a.id <> r.id
      and a.kind = 'ADJUSTMENT' and a.status in ('PENDING','APPROVED')
      and a.proposed_in < r.proposed_out and a.proposed_out > r.proposed_in
  ) or exists (
    select from public.work_schedules w where w.employee_id = r.employee_id
      and w.id is distinct from r.schedule_id and w.status = 'SCHEDULED'
      and w.scheduled_start_at < r.proposed_out and w.scheduled_end_at > r.proposed_in
  ) or exists (
    select from public.attendance_sessions a where a.employee_id = r.employee_id
      and a.schedule_id is distinct from r.schedule_id
      and a.checked_in_at < r.proposed_out
      and coalesce(a.checked_out_at, a.checkout_deadline_at) > r.proposed_in
  ) then
    raise exception 'SUPPLEMENTAL_OVERLAP' using errcode = '23P01';
  end if;
end;
$$;

create function private.guard_supplemental_overlap()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if new.kind = 'ADJUSTMENT' and new.status in ('PENDING','APPROVED') then
    -- Legacy adjustments retain their existing behavior unless they conflict with a supplemental request.
    if new.supplemental_type is not null or exists (
      select from public.employee_requests a where a.employee_id = new.employee_id
        and a.supplemental_type is not null and a.status in ('PENDING','APPROVED')
        and a.proposed_in < new.proposed_out and a.proposed_out > new.proposed_in
    ) then
      perform private.validate_supplemental_overlap(new);
    end if;
  end if;
  return new;
end;
$$;
create trigger guard_supplemental_overlap before insert or update of status on public.employee_requests
  for each row execute function private.guard_supplemental_overlap();

create function public.employee_supplemental_request_create(p_type text, p_date date, p_schedule uuid,
  p_branch uuid, p_reason text, p_in timestamptz, p_out timestamptz, p_attachment text)
returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid();
  s public.work_schedules%rowtype;
  a public.attendance_sessions%rowtype;
  branch uuid := p_branch;
  department uuid;
  request_id uuid;
begin
  if actor is null or not exists (select from public.profiles where id = actor and role in ('EMPLOYEE','MANAGER')) then
    raise exception 'REQUEST_FORBIDDEN' using errcode = '42501';
  end if;
  if p_type is null or p_type not in ('MISSING_IN','MISSING_OUT','MISSING_BOTH','CORRECTION','OVERTIME','UNASSIGNED')
    or (p_schedule is null) <> (p_type = 'UNASSIGNED') or p_date is null or not isfinite(p_date)
    or coalesce(char_length(btrim(p_reason)),0) not between 1 and 500 then
    raise exception 'REQUEST_WINDOW' using errcode = '22023';
  end if;
  if p_schedule is not null then
    select branch_id into branch from public.work_schedules where id = p_schedule and employee_id = actor;
    if not found then raise exception 'REQUEST_FORBIDDEN' using errcode = '42501'; end if;
  end if;
  perform public.phase3_lock_mutation(array[actor],array[branch]);
  if branch is null or not private.employee_shift_eligible(actor,branch) or not exists (
    select from public.employees e join public.branch_assignments b on b.user_id=e.user_id
    where e.user_id=actor and e.start_date <= p_date and b.branch_id=branch and b.assigned_at <= p_date and b.ended_at is null
  ) then raise exception 'REQUEST_FORBIDDEN' using errcode = '42501'; end if;
  if p_schedule is not null then
    select * into s from public.work_schedules where id=p_schedule and employee_id=actor and branch_id=branch
      and work_date=p_date and status='SCHEDULED' for update;
    if not found or exists (select from public.employee_requests where schedule_id=p_schedule and kind='LEAVE' and status='APPROVED') then
      raise exception 'SCHEDULE_CHANGED' using errcode = '22023';
    end if;
    select * into a from public.attendance_sessions where schedule_id=s.id;
    department := s.department_id_snapshot;
    if p_type = 'MISSING_IN' then
      if a.checked_in_at is not null or (a.checked_out_at is not null and p_out is not null) then
        raise exception 'SUPPLEMENTAL_ORIGINAL_MISSING' using errcode = '22023'; end if;
      p_out := coalesce(a.checked_out_at,p_out);
    elsif p_type = 'MISSING_OUT' then
      if a.checked_in_at is null or a.checked_out_at is not null or p_in is not null then
        raise exception 'SUPPLEMENTAL_ORIGINAL_MISSING' using errcode = '22023'; end if;
      p_in := a.checked_in_at;
    elsif p_type = 'MISSING_BOTH' and (a.checked_in_at is not null or a.checked_out_at is not null) then
      raise exception 'SUPPLEMENTAL_ORIGINAL_MISSING' using errcode = '22023';
    end if;
    if p_type <> 'OVERTIME' then
      perform private.employee_request_validate_window(s,'ADJUSTMENT',p_in,p_out,clock_timestamp());
    elsif s.scheduled_end_at > clock_timestamp() or
      (p_in < s.scheduled_end_at and p_out > s.scheduled_start_at)
      or p_in < s.scheduled_start_at - interval '24 hours' or p_out > s.scheduled_end_at + interval '24 hours' then
      raise exception 'REQUEST_WINDOW' using errcode = '22023';
    end if;
  else
    select department_id into department from public.employees where user_id=actor;
    if (p_in at time zone 'Asia/Ho_Chi_Minh')::date is distinct from p_date then
      raise exception 'REQUEST_WINDOW' using errcode = '22023';
    end if;
  end if;
  if p_in is null or p_out is null or not isfinite(p_in) or not isfinite(p_out)
    or p_in >= p_out or p_out > clock_timestamp() or p_out-p_in > interval '24 hours' then
    raise exception 'REQUEST_WINDOW' using errcode = '22023';
  end if;
  if p_attachment is not null and (split_part(p_attachment,'/',1) is distinct from actor::text
    or not exists (select from storage.objects where bucket_id='request-attachments' and name=p_attachment)) then
    raise exception 'INVALID_ATTACHMENT' using errcode = '22023';
  end if;
  insert into public.employee_requests(schedule_id,employee_id,branch_id,kind,reason,proposed_in,proposed_out,
    schedule_version,schedule_label,requester_name,attachment_path,supplemental_type,work_date,
    department_id_snapshot,original_in,original_out,requester_role)
  values (p_schedule,actor,branch,'ADJUSTMENT',btrim(p_reason),p_in,p_out,s.updated_at,
    case when p_schedule is null then 'Ca làm bổ sung' else concat(s.shift_name_snapshot,' · ',
      to_char(s.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI'),' → ',
      to_char(s.scheduled_end_at at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI')) end,
    (select full_name from public.profiles where id=actor),p_attachment,p_type,p_date,department,a.checked_in_at,a.checked_out_at,
    (select role::text from public.profiles where id=actor))
  returning id into request_id;
  return request_id;
end;
$$;

alter function public.employee_request_decide(uuid,boolean) set schema private;
revoke all on function private.employee_request_decide(uuid,boolean) from public,anon,authenticated,service_role;

create function public.employee_request_decide(p_id uuid, p_approve boolean, p_note text)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid();
  r public.employee_requests%rowtype;
  s public.work_schedules%rowtype;
  a public.attendance_sessions%rowtype;
begin
  select * into r from public.employee_requests where id=p_id;
  if not found or actor is null or p_approve is null or actor=r.employee_id or actor=r.counterpart_id
    or not public.phase3_can_manage_branch(r.branch_id)
    or (r.supplemental_type is not null and exists (select from public.profiles where id=r.employee_id and role='MANAGER')
      and not public.phase3_is_admin()) then
    raise exception 'REQUEST_FORBIDDEN' using errcode='42501';
  end if;
  if char_length(p_note) > 500 then raise exception 'REQUEST_WINDOW' using errcode='22023'; end if;
  if r.supplemental_type is null then
    perform private.employee_request_decide(p_id,p_approve);
    update public.employee_requests set decision_note=nullif(btrim(p_note),'') where id=p_id;
    return;
  end if;
  perform public.phase3_lock_mutation(array[r.employee_id],array[r.branch_id]);
  select * into strict r from public.employee_requests where id=p_id for update;
  if not public.phase3_can_manage_branch(r.branch_id) or
    (exists (select from public.profiles where id=r.employee_id and role='MANAGER') and not public.phase3_is_admin()) then
    raise exception 'REQUEST_FORBIDDEN' using errcode='42501';
  end if;
  if r.status <> 'PENDING' then raise exception 'REQUEST_ALREADY_DECIDED' using errcode='40001'; end if;
  if p_approve then
    if not private.employee_shift_eligible(r.employee_id,r.branch_id) then
      raise exception 'SCHEDULE_CHANGED' using errcode='22023'; end if;
    if r.schedule_id is not null then
      select * into s from public.work_schedules where id=r.schedule_id for update;
      select * into a from public.attendance_sessions where schedule_id=r.schedule_id;
      if s.id is null or s.status <> 'SCHEDULED' or s.updated_at is distinct from r.schedule_version
        or a.checked_in_at is distinct from r.original_in or a.checked_out_at is distinct from r.original_out then
        raise exception 'SCHEDULE_CHANGED' using errcode='22023'; end if;
    end if;
  end if;
  update public.employee_requests set status=case when p_approve then 'APPROVED' else 'REJECTED' end,
    decided_by=actor, decided_at=clock_timestamp(), decision_note=nullif(btrim(p_note),'') where id=p_id;
end;
$$;

create function public.employee_request_decide(p_id uuid,p_approve boolean)
returns void language sql security definer set search_path = pg_catalog as $$
  select public.employee_request_decide(p_id,p_approve,null);
$$;

revoke all on function private.validate_supplemental_overlap(public.employee_requests), private.guard_supplemental_overlap()
  from public,anon,authenticated,service_role;
revoke all on function public.employee_request_decide(uuid,boolean),public.employee_request_decide(uuid,boolean,text),
  public.employee_supplemental_request_create(text,date,uuid,uuid,text,timestamptz,timestamptz,text)
  from public,anon,authenticated,service_role;
grant execute on function public.employee_request_decide(uuid,boolean),public.employee_request_decide(uuid,boolean,text),
  public.employee_supplemental_request_create(text,date,uuid,uuid,text,timestamptz,timestamptz,text) to authenticated;

commit;
