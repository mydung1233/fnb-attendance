begin;

alter table public.work_schedules add column assignment_request_id uuid
  references public.employee_requests(id) on delete restrict;
alter table public.employee_requests
  drop constraint employee_requests_kind_check,
  drop constraint employee_requests_check1,
  add column counterpart_id uuid references public.profiles(id),
  add column counterpart_schedule_id uuid references public.work_schedules(id) on delete restrict,
  add column proposed_shift_id uuid references public.shifts(id) on delete restrict,
  add column counterpart_accepted boolean,
  add column counterpart_responded_at timestamptz,
  add column schedule_version timestamptz,
  add column counterpart_version timestamptz,
  add column proposed_shift_version timestamptz,
  add column schedule_label text,
  add column counterpart_label text,
  add column proposed_shift_label text,
  add column requester_name text,
  add column counterpart_name text,
  add constraint employee_requests_kind_check check (kind in
    ('LEAVE','ADJUSTMENT','EXCHANGE','REPLACEMENT','RESCHEDULE','LATE','EARLY','TEMPORARY_LEAVE')),
  add constraint employee_requests_times_check check (
    (kind in ('LEAVE','EXCHANGE','REPLACEMENT','RESCHEDULE') and proposed_in is null and proposed_out is null)
    or (kind = 'LATE' and proposed_in is not null and isfinite(proposed_in) and proposed_out is null)
    or (kind = 'EARLY' and proposed_out is not null and isfinite(proposed_out) and proposed_in is null)
    or (kind in ('ADJUSTMENT','TEMPORARY_LEAVE') and proposed_in is not null and proposed_out is not null
      and isfinite(proposed_in) and isfinite(proposed_out) and proposed_in < proposed_out)),
  add constraint employee_requests_counterpart_check check (
    (kind in ('EXCHANGE','REPLACEMENT')) = (counterpart_id is not null)
    and (counterpart_id is null or counterpart_id <> employee_id)
    and (kind = 'EXCHANGE') = (counterpart_schedule_id is not null)
    and (kind = 'RESCHEDULE') = (proposed_shift_id is not null)
    and (counterpart_accepted is null) = (counterpart_responded_at is null)
    and (counterpart_accepted is null or counterpart_id is not null));

drop index public.employee_requests_one_active_per_shift;
create unique index employee_requests_one_active_per_kind on public.employee_requests(schedule_id, kind)
  where status in ('PENDING', 'APPROVED');
create index employee_requests_counterpart on public.employee_requests(counterpart_id, created_at desc)
  where counterpart_id is not null;
alter policy employee_request_read on public.employee_requests
  using (employee_id = auth.uid() or counterpart_id = auth.uid() or public.phase3_can_manage_branch(branch_id));

create function private.employee_shift_eligible(p_employee uuid, p_branch uuid)
returns boolean language sql stable set search_path = pg_catalog as $$
  select exists (
    select from public.employees e join public.profiles p on p.id = e.user_id
    join public.branch_assignments a on a.user_id = e.user_id
    join public.branches b on b.id = a.branch_id
    where e.user_id = p_employee and e.is_active and p.role in ('EMPLOYEE','MANAGER')
      and b.id = p_branch and b.is_active and a.ended_at is null
      and greatest(e.start_date, a.assigned_at) <= (now() at time zone 'Asia/Ho_Chi_Minh')::date
  )
$$;

create function private.employee_request_validate_window(s public.work_schedules, k text,
  p_in timestamptz, p_out timestamptz, at_time timestamptz, p_is_decision boolean default false)
returns void language plpgsql set search_path = pg_catalog as $$
begin
  if s.status is distinct from 'SCHEDULED' or not (
    case k
      when 'LEAVE' then at_time < s.scheduled_start_at
      when 'EXCHANGE' then at_time < s.scheduled_start_at
      when 'REPLACEMENT' then at_time < s.scheduled_start_at
      when 'RESCHEDULE' then at_time < s.scheduled_start_at
      when 'LATE' then (case when p_is_decision then at_time < s.scheduled_end_at else at_time < s.scheduled_start_at end)
        and p_in > s.scheduled_start_at and p_in < s.scheduled_end_at
      when 'EARLY' then p_out > greatest(at_time, s.scheduled_start_at) and p_out < s.scheduled_end_at
      when 'TEMPORARY_LEAVE' then (case when p_is_decision then at_time < s.scheduled_end_at else p_in > at_time end)
        and p_in >= s.scheduled_start_at and p_out <= s.scheduled_end_at
      when 'ADJUSTMENT' then at_time >= s.scheduled_end_at and p_out <= at_time
        and p_in >= s.scheduled_start_at - interval '2 hours' and p_out <= s.scheduled_end_at + interval '2 hours'
      else false
    end
  ) is true then raise exception 'REQUEST_WINDOW' using errcode = '22023'; end if;
end;
$$;

create function public.employee_shift_request_options(p_schedule uuid)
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
      where e.user_id <> s.employee_id and private.employee_shift_eligible(e.user_id,s.branch_id)), '[]'::jsonb),
    'exchanges', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'label',
      concat_ws(' · ', coalesce(nullif(p.full_name,''),e.employee_code), w.work_date, w.shift_name_snapshot,
        to_char(w.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh','HH24:MI') || '–' ||
        to_char(w.scheduled_end_at at time zone 'Asia/Ho_Chi_Minh','HH24:MI')))
        order by w.scheduled_start_at,w.id)
      from public.work_schedules w join public.profiles p on p.id = w.employee_id
      join public.employees e on e.user_id = w.employee_id
      where w.employee_id <> s.employee_id and w.branch_id = s.branch_id and w.status = 'SCHEDULED'
        and w.scheduled_start_at > now() and w.work_date between s.work_date - 7 and s.work_date + 7
        and private.employee_shift_eligible(w.employee_id,w.branch_id)), '[]'::jsonb),
    'shifts', coalesce((select jsonb_agg(jsonb_build_object('id',t.id, 'label',
      t.name || ' · ' || to_char(t.start_time,'HH24:MI') || '–' || to_char(t.end_time,'HH24:MI')) order by t.start_time,t.id)
      from public.shifts t where t.branch_id = s.branch_id and t.id <> s.shift_id and t.is_active
        and (s.work_date + t.start_time) at time zone 'Asia/Ho_Chi_Minh' > now()), '[]'::jsonb));
end;
$$;

create function public.employee_shift_request_create(p_schedule uuid, p_kind text, p_reason text,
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
    or (p_kind = 'REPLACEMENT') <> (p_counterpart is not null)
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
  if p_kind in ('EXCHANGE','REPLACEMENT') and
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

create or replace function public.employee_request_create(p_schedule uuid, p_kind text, p_reason text,
  p_in timestamptz default null, p_out timestamptz default null)
returns uuid language sql security definer set search_path = pg_catalog as $$
  select public.employee_shift_request_create(p_schedule,p_kind,p_reason,p_in,p_out,null,null,null);
$$;

create function public.employee_request_respond(p_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare r public.employee_requests%rowtype;
begin
  select * into r from public.employee_requests where id = p_id and counterpart_id = auth.uid() for update;
  if not found or p_accept is null or not private.employee_shift_eligible(auth.uid(),r.branch_id) then
    raise exception 'REQUEST_FORBIDDEN' using errcode = '42501';
  end if;
  if r.status <> 'PENDING' or r.counterpart_accepted is not null then
    raise exception 'REQUEST_ALREADY_DECIDED' using errcode = '40001';
  end if;
  if p_accept and not exists (select from public.work_schedules s where s.id = r.schedule_id
    and s.status = 'SCHEDULED' and s.updated_at = r.schedule_version and s.scheduled_start_at > clock_timestamp()) then
    raise exception 'SCHEDULE_CHANGED' using errcode = '22023';
  end if;
  if p_accept and r.counterpart_schedule_id is not null and not exists (select from public.work_schedules s
    where s.id = r.counterpart_schedule_id and s.status = 'SCHEDULED' and s.updated_at = r.counterpart_version
      and s.scheduled_start_at > clock_timestamp()) then
    raise exception 'SCHEDULE_CHANGED' using errcode = '22023';
  end if;
  update public.employee_requests set counterpart_accepted = p_accept, counterpart_responded_at = clock_timestamp(),
    status = case when p_accept then 'PENDING' else 'REJECTED' end,
    decided_by = case when not p_accept then auth.uid() end,
    decided_at = case when not p_accept then clock_timestamp() end
    where id = r.id;
end;
$$;

create table public.shift_tasks (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.work_schedules(id) on delete restrict,
  title text not null check (length(btrim(title)) between 1 and 200),
  assigned_by uuid not null references public.profiles(id),
  created_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id),
  review_note text check (length(review_note) <= 500),
  check ((reviewed_at is null) = (reviewed_by is null)),
  check (reviewed_at is null or completed_at is not null)
);
create index shift_tasks_schedule on public.shift_tasks(schedule_id,created_at);
alter table public.shift_tasks enable row level security;
revoke all on public.shift_tasks from public, anon, authenticated, service_role;
grant select on public.shift_tasks to authenticated;
create policy shift_tasks_read on public.shift_tasks for select to authenticated using (
  exists (select from public.work_schedules s where s.id = schedule_id
    and (s.employee_id = auth.uid() or public.phase3_can_manage_branch(s.branch_id)))
);

create function public.shift_task_save(p_schedule uuid, p_action text, p_task uuid, p_text text)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare
  s public.work_schedules%rowtype;
  actor uuid := auth.uid();
begin
  select * into s from public.work_schedules where id = p_schedule for share;
  if not found or actor is null or (p_action = 'COMPLETE' and s.employee_id <> actor)
    or (p_action in ('ASSIGN','REVIEW') and not public.phase3_can_manage_branch(s.branch_id)) then
    raise exception 'REQUEST_FORBIDDEN' using errcode = '42501';
  end if;
  if s.status <> 'SCHEDULED' then raise exception 'SCHEDULE_CHANGED' using errcode = '22023'; end if;
  case p_action
    when 'ASSIGN' then
      if s.scheduled_end_at <= clock_timestamp() then raise exception 'REQUEST_WINDOW' using errcode = '22023'; end if;
      insert into public.shift_tasks(schedule_id,title,assigned_by) values (s.id,btrim(p_text),actor);
    when 'COMPLETE' then
      if not private.employee_shift_eligible(actor,s.branch_id) then raise exception 'REQUEST_FORBIDDEN' using errcode = '42501'; end if;
      if s.scheduled_start_at > clock_timestamp() then raise exception 'REQUEST_WINDOW' using errcode = '22023'; end if;
      update public.shift_tasks set completed_at = clock_timestamp()
        where id = p_task and schedule_id = s.id and completed_at is null;
    when 'REVIEW' then
      update public.shift_tasks set reviewed_at = clock_timestamp(), reviewed_by = actor, review_note = nullif(btrim(p_text),'')
        where id = p_task and schedule_id = s.id and completed_at is not null and reviewed_at is null;
    else raise exception 'REQUEST_WINDOW' using errcode = '22023';
  end case;
  if not found then raise exception 'REQUEST_ALREADY_DECIDED' using errcode = '40001'; end if;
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

    if r.kind = 'LEAVE' then
      perform public.phase3_work_schedule_cancel(s.id,'Nghỉ ca theo yêu cầu đã duyệt');
    elsif r.kind = 'RESCHEDULE' then
      perform 1 from public.shifts where id = r.proposed_shift_id and updated_at = r.proposed_shift_version for share;
      if not found then raise exception 'SCHEDULE_CHANGED' using errcode = '22023'; end if;
      perform public.phase3_work_schedule_update(s.id,s.employee_id,s.branch_id,r.proposed_shift_id,s.work_date,s.note);
      update public.work_schedules set assignment_request_id = r.id where id = s.id;
    elsif r.kind in ('EXCHANGE','REPLACEMENT') then
      if not private.employee_shift_eligible(r.counterpart_id,r.branch_id) then
        raise exception 'INVALID_COUNTERPART' using errcode = '22023';
      end if;
      if r.kind = 'EXCHANGE' then
        select * into strict other from public.work_schedules where id = r.counterpart_schedule_id;
        if other.updated_at is distinct from r.counterpart_version then raise exception 'SCHEDULE_CHANGED' using errcode = '22023'; end if;
        perform private.employee_request_validate_window(other,r.kind,null,null,decision_at,true);
        perform public.phase3_work_schedule_cancel(other.id,'Đổi ca theo yêu cầu đã duyệt');
      end if;
      perform public.phase3_work_schedule_cancel(s.id,'Chuyển ca theo yêu cầu đã duyệt');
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

-- Prevent check-in for historical approvals that predate cancellation on approval.
create function private.attendance_reject_approved_leave()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if exists (select from public.employee_requests r where r.schedule_id = new.schedule_id
      and r.kind = 'LEAVE' and r.status = 'APPROVED') then
    raise exception 'Approved leave prevents check-in' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.attendance_reject_approved_leave() from public, anon, authenticated, service_role;
create trigger attendance_approved_leave before insert on public.attendance_sessions
  for each row execute function private.attendance_reject_approved_leave();

revoke all on function private.employee_shift_eligible(uuid,uuid),
  private.employee_request_validate_window(public.work_schedules,text,timestamptz,timestamptz,timestamptz,boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.employee_shift_request_options(uuid),
  public.employee_shift_request_create(uuid,text,text,timestamptz,timestamptz,uuid,uuid,uuid),
  public.employee_request_respond(uuid,boolean), public.shift_task_save(uuid,text,uuid,text)
  from public, anon, authenticated, service_role;
grant execute on function public.employee_shift_request_options(uuid),
  public.employee_shift_request_create(uuid,text,text,timestamptz,timestamptz,uuid,uuid,uuid),
  public.employee_request_respond(uuid,boolean), public.shift_task_save(uuid,text,uuid,text)
  to authenticated;

commit;
