begin;

create table public.attendance_corrections (
  id uuid primary key,
  employee_id uuid not null references public.profiles(id),
  actor_id uuid not null references public.profiles(id),
  actor_name text,
  actor_role text not null check (actor_role in ('ADMIN','MANAGER')),
  branch_id uuid not null references public.branches(id),
  department_id_snapshot uuid references public.departments(id),
  work_date date not null,
  schedule_id uuid references public.work_schedules(id),
  session_id uuid references public.attendance_sessions(schedule_id),
  correction_type text not null check (correction_type in ('MISSING_IN','MISSING_OUT','MISSING_BOTH','CORRECTION','OVERTIME','UNASSIGNED')),
  original_in timestamptz,
  original_out timestamptz,
  previous_in timestamptz,
  previous_out timestamptz,
  proposed_in timestamptz not null,
  proposed_out timestamptz not null check (proposed_out > proposed_in),
  previous_minutes integer not null,
  approved_minutes integer not null,
  reason text not null check (char_length(reason) between 1 and 500),
  attachment_path text,
  created_at timestamptz not null default clock_timestamp(),
  previous_id uuid references public.attendance_corrections(id),
  status text not null default 'EFFECTIVE' check (status in ('EFFECTIVE','SUPERSEDED','REVOKED')),
  revoked_by uuid references public.profiles(id),
  revoked_by_name text,
  revoked_at timestamptz,
  revocation_reason text,
  revoked_previous_minutes integer,
  revoked_result_minutes integer
);
create unique index attendance_corrections_effective_regular on public.attendance_corrections(schedule_id)
where status='EFFECTIVE' and correction_type<>'OVERTIME' and schedule_id is not null;
create index attendance_corrections_employee_date on public.attendance_corrections(employee_id,work_date);
create index attendance_corrections_schedule on public.attendance_corrections(schedule_id,created_at);
create index attendance_corrections_attachment on public.attendance_corrections(attachment_path) where attachment_path is not null;
alter table public.attendance_corrections enable row level security;
revoke all on public.attendance_corrections from public,anon,authenticated,service_role;
grant select on public.attendance_corrections to authenticated;
create policy attendance_corrections_read on public.attendance_corrections for select to authenticated
using (employee_id=(select auth.uid()) or public.phase3_can_manage_branch(branch_id));
create policy attendance_correction_attachment_read on storage.objects for select to authenticated
using (bucket_id='request-attachments' and exists (
  select from public.attendance_corrections c where c.attachment_path=storage.objects.name
));

create function public.attendance_correction_branch_assignments(p_from date,p_to date,p_branch uuid)
returns table(id uuid,user_id uuid,branch_id uuid,assigned_at date,ended_at date,full_name text,employee_code text,
  role text,start_date date,is_active boolean,department_id uuid,department_name text)
language sql stable security definer set search_path=pg_catalog as $$
  select b.id,b.user_id,b.branch_id,b.assigned_at,b.ended_at,p.full_name,e.employee_code,p.role::text,
    e.start_date,e.is_active,e.department_id,d.name
  from public.branch_assignments b
  join public.employees e on e.user_id=b.user_id
  join public.profiles p on p.id=b.user_id
  left join public.departments d on d.id=e.department_id
  where isfinite(p_from) and isfinite(p_to) and p_to-p_from between 0 and 31
    and b.assigned_at<=p_to and (b.ended_at is null or b.ended_at>p_from)
    and (p_branch is null or b.branch_id=p_branch)
    and public.phase3_can_manage_branch(b.branch_id)
    and (p.role='EMPLOYEE' or (p.role='MANAGER' and public.phase3_is_admin()));
$$;
revoke all on function public.attendance_correction_branch_assignments(date,date,uuid) from public,anon,authenticated,service_role;
grant execute on function public.attendance_correction_branch_assignments(date,date,uuid) to authenticated;

create function private.correction_regular(p_schedule uuid, p_except uuid default null)
returns table(start_at timestamptz,end_at timestamptz) language sql stable set search_path=pg_catalog as $$
  select x.start_at,x.end_at from (
    select c.proposed_in as start_at,c.proposed_out as end_at,1 as priority,c.created_at
    from public.attendance_corrections c where c.schedule_id=p_schedule
      and c.correction_type<>'OVERTIME' and c.id is distinct from p_except
      and (c.status='EFFECTIVE' or (p_except is not null and c.status='SUPERSEDED'))
    union all
    select r.proposed_in,r.proposed_out,2,r.decided_at from public.employee_requests r
    where r.schedule_id=p_schedule and r.kind='ADJUSTMENT' and r.status='APPROVED' and r.supplemental_type is distinct from 'OVERTIME'
    union all
    select a.checked_in_at,a.checked_out_at,3,a.checked_in_at from public.attendance_sessions a where a.schedule_id=p_schedule
  ) x order by x.priority,x.created_at desc limit 1;
$$;

create function private.correction_period_conflicts(p_employee uuid,p_schedule uuid,p_in timestamptz,p_out timestamptz,
  p_overtime boolean,p_except uuid default null)
returns boolean language sql stable set search_path=pg_catalog as $$
  select exists (
    select from public.attendance_corrections c where c.employee_id=p_employee and c.status='EFFECTIVE'
      and c.id is distinct from p_except
      and (p_schedule is null or c.schedule_id is distinct from p_schedule or c.correction_type='OVERTIME' or p_overtime)
      and c.proposed_in<p_out and c.proposed_out>p_in
  ) or exists (
    select from public.employee_requests r where r.employee_id=p_employee and r.kind='ADJUSTMENT' and r.status='APPROVED'
      and (p_schedule is null or r.schedule_id is distinct from p_schedule or r.supplemental_type='OVERTIME' or p_overtime)
      and (r.schedule_id is null or r.supplemental_type='OVERTIME' or not exists (
        select from public.attendance_corrections c where c.schedule_id=r.schedule_id and c.status='EFFECTIVE'
          and c.correction_type<>'OVERTIME' and c.id is distinct from p_except))
      and r.proposed_in<p_out and r.proposed_out>p_in
  ) or exists (
    select from public.work_schedules w left join public.attendance_sessions a on a.schedule_id=w.id
    where w.employee_id=p_employee and w.status='SCHEDULED'
      and (p_schedule is null or w.id<>p_schedule or p_overtime)
      and (w.scheduled_start_at<p_out and w.scheduled_end_at>p_in
        or (a.checked_in_at<p_out and coalesce(a.checked_out_at,a.checkout_deadline_at)>p_in
          and not exists (select from public.attendance_corrections c where c.schedule_id=w.id
            and c.status='EFFECTIVE' and c.correction_type<>'OVERTIME' and c.id is distinct from p_except)
          and not exists (select from public.employee_requests r where r.schedule_id=w.id and r.kind='ADJUSTMENT'
            and r.status='APPROVED' and r.supplemental_type is distinct from 'OVERTIME')))
  );
$$;

create function private.correction_credit_minutes(p_schedule uuid,p_in timestamptz,p_out timestamptz,p_overtime boolean)
returns integer language sql stable set search_path=pg_catalog as $$
  select case when p_in is null or p_out is null then 0 else greatest(0,floor(extract(epoch from (
    p_out-p_in-coalesce((select greatest(interval '0',least(p_out,r.proposed_out)-greatest(p_in,r.proposed_in))
      from public.employee_requests r where r.schedule_id=p_schedule and r.kind='TEMPORARY_LEAVE' and r.status='APPROVED'),interval '0')
  ))/60)::integer-case when p_overtime then 0 else coalesce(
    (select w.break_minutes_snapshot from public.work_schedules w where w.id=p_schedule),0) end) end;
$$;

create function private.correction_total(p_schedule uuid,p_in timestamptz,p_out timestamptz,p_except uuid default null)
returns integer language sql stable set search_path=pg_catalog as $$
  select private.correction_credit_minutes(p_schedule,p_in,p_out,false)+coalesce((
    select sum(private.correction_credit_minutes(p_schedule,t.proposed_in,t.proposed_out,true))::integer from (
      select r.proposed_in,r.proposed_out from public.employee_requests r where r.schedule_id=p_schedule
        and r.supplemental_type='OVERTIME' and r.status='APPROVED'
      union all
      select c.proposed_in,c.proposed_out from public.attendance_corrections c where c.schedule_id=p_schedule
        and c.correction_type='OVERTIME' and c.status='EFFECTIVE' and c.id is distinct from p_except
    ) t
  ),0);
$$;

alter table public.shift_notification_events alter column schedule_id drop not null;
create function private.notify_attendance_correction(c public.attendance_corrections, p_revoked boolean)
returns void language plpgsql set search_path=pg_catalog as $$
declare
  tick timestamptz := case when p_revoked then c.revoked_at else c.created_at end;
  event_id text := c.id::text||case when p_revoked then ':revoked' else ':applied' end;
  shift_label text := coalesce((select shift_name_snapshot from public.work_schedules where id=c.schedule_id),'Ca làm việc bổ sung');
  action_label text := case c.correction_type when 'MISSING_IN' then 'bổ sung giờ vào'
    when 'MISSING_OUT' then 'bổ sung giờ ra' when 'MISSING_BOTH' then 'bổ sung cả giờ vào và ra'
    when 'OVERTIME' then 'bổ sung giờ làm thêm' when 'UNASSIGNED' then 'bổ sung ca làm việc' else 'điều chỉnh giờ chấm công' end;
begin
  insert into public.shift_notification_events(user_id,id,schedule_id,schedule_start,schedule_version,created_at,payload)
  values (c.employee_id,event_id,c.schedule_id,c.proposed_in,tick,tick,jsonb_build_object(
    'uid',c.employee_id,'id',event_id,'scheduleId',c.id,
    'correctionId',c.id,'type','ATTENDANCE_CORRECTION','at',floor(extract(epoch from tick)*1000),
    'expires',floor(extract(epoch from tick+interval '24 hours')*1000),
    'title',case when p_revoked then 'Điều chỉnh công đã được thu hồi' else 'Giờ công của bạn đã được điều chỉnh' end,
    'body',format('%s %s · %s (%s). Vui lòng kiểm tra lịch sử điều chỉnh.',
      case when p_revoked then 'Quản trị viên đã thu hồi' when c.actor_role='MANAGER' then 'Quản lý đã' else 'Quản trị viên đã' end,
      action_label,shift_label,to_char(c.work_date,'DD/MM/YYYY'))))
  on conflict do nothing;
end;
$$;

create function public.attendance_correction_apply(p_id uuid,p_employee uuid,p_branch uuid,p_date date,p_schedule uuid,
  p_type text,p_in timestamptz,p_out timestamptz,p_reason text,p_attachment text,p_expected uuid)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor uuid := auth.uid();
  actor_profile public.profiles%rowtype;
  s public.work_schedules%rowtype;
  a public.attendance_sessions%rowtype;
  c public.attendance_corrections%rowtype;
  target_role text;
  department uuid;
  previous uuid;
  revision uuid;
  old_in timestamptz;
  old_out timestamptz;
  new_in timestamptz := p_in;
  new_out timestamptz := p_out;
  overtime boolean := p_type='OVERTIME';
  before_minutes integer;
  after_minutes integer;
begin
  if actor is null or actor=p_employee or not public.phase3_can_manage_branch(p_branch) then
    raise exception 'Bạn không có quyền bổ sung công cho nhân viên này.' using errcode='42501';
  end if;
  perform public.phase3_lock_mutation(array[p_employee],array[p_branch]);
  select * into actor_profile from public.profiles where id=actor;
  select p.role,e.department_id into target_role,department from public.profiles p
    join public.employees e on e.user_id=p.id where p.id=p_employee and e.start_date<=p_date;
  if not found or not public.phase3_can_manage_branch(p_branch)
    or actor_profile.role not in ('ADMIN','MANAGER')
    or target_role not in ('EMPLOYEE','MANAGER') or (actor_profile.role='MANAGER' and target_role<>'EMPLOYEE')
    or not exists (select from public.branch_assignments b where b.user_id=p_employee and b.branch_id=p_branch
      and b.assigned_at<=p_date and (b.ended_at is null or b.ended_at>p_date)) then
    raise exception 'Nhân viên hoặc chi nhánh nằm ngoài phạm vi bổ sung công.' using errcode='42501';
  end if;
  select * into c from public.attendance_corrections where id=p_id;
  if found then
    if (c.actor_id,c.employee_id,c.branch_id,c.work_date,c.schedule_id,c.correction_type,c.reason,c.attachment_path)
      is not distinct from (actor,p_employee,p_branch,p_date,p_schedule,p_type,btrim(p_reason),p_attachment)
      and (p_in is null or p_in=c.proposed_in) and (p_out is null or p_out=c.proposed_out) then return c.id; end if;
    raise exception 'Mã bổ sung công đã được sử dụng.' using errcode='23505';
  end if;
  if p_id is null or p_date is null or not isfinite(p_date) or p_type is null
    or p_type not in ('MISSING_IN','MISSING_OUT','MISSING_BOTH','CORRECTION','OVERTIME','UNASSIGNED')
    or coalesce(char_length(btrim(p_reason)),0) not between 1 and 500
    or (p_schedule is null and p_type not in ('UNASSIGNED','OVERTIME'))
    or (p_schedule is not null and p_type='UNASSIGNED')
    or ((p_in is null) <> (p_type='MISSING_OUT')) or (p_out is null and p_type<>'MISSING_IN') then
    raise exception 'Vui lòng kiểm tra loại bổ sung, thời gian và lý do.' using errcode='22023';
  end if;
  if p_attachment is not null and (split_part(p_attachment,'/',1)<>actor::text or not exists (
    select from storage.objects where bucket_id='request-attachments' and name=p_attachment)) then
    raise exception 'Ảnh đính kèm không hợp lệ.' using errcode='22023';
  end if;
  if p_schedule is not null then
    select * into s from public.work_schedules where id=p_schedule and employee_id=p_employee
      and branch_id=p_branch and work_date=p_date for update;
    if not found or s.status<>'SCHEDULED' or s.scheduled_end_at>clock_timestamp() then
      raise exception 'Chỉ có thể bổ sung công cho ca đã kết thúc thuộc nhân viên và chi nhánh đã chọn.' using errcode='22023';
    end if;
    department := s.department_id_snapshot;
    select * into a from public.attendance_sessions where schedule_id=p_schedule;
    if a.checked_in_at is not null and a.checked_out_at is null and a.checkout_deadline_at>=clock_timestamp() then
      raise exception 'Ca vẫn còn trong thời hạn Check-out trực tiếp.' using errcode='22023';
    end if;
    select id into revision from public.attendance_corrections where schedule_id=p_schedule
      order by greatest(created_at,revoked_at) desc,id desc limit 1;
    if revision is distinct from p_expected then
      raise exception 'Giờ công vừa thay đổi. Hãy tải lại và kiểm tra trước khi xác nhận.' using errcode='40001';
    end if;
    select id into previous from public.attendance_corrections where schedule_id=p_schedule
      and status='EFFECTIVE' and correction_type<>'OVERTIME';
    select start_at,end_at into old_in,old_out from private.correction_regular(p_schedule);
    if p_type='MISSING_IN' and old_in is null then
      if old_out is not null and p_out is not null and p_out<>old_out then
        raise exception 'Giờ ra đã được ghi nhận. Hãy chọn điều chỉnh giờ chấm công để thay đổi.' using errcode='22023';
      end if;
      new_out := coalesce(old_out,p_out);
      if new_out is null then
        raise exception 'Vui lòng nhập giờ kết thúc làm việc thực tế.' using errcode='22023';
      end if;
    elsif p_type='MISSING_OUT' and old_in is not null and old_out is null then new_in := old_in;
    elsif (p_type='MISSING_BOTH' and (old_in is not null or old_out is not null)) or p_type in ('MISSING_IN','MISSING_OUT') then
      raise exception 'Giờ chấm công hiện tại không phù hợp với loại bổ sung đã chọn.' using errcode='22023';
    end if;
  end if;
  if new_in is null or new_out is null or not isfinite(new_in) or not isfinite(new_out)
    or new_out<=new_in or new_out>clock_timestamp() or new_out-new_in>interval '24 hours'
    or (p_schedule is null and (new_in at time zone 'Asia/Ho_Chi_Minh')::date<>p_date)
    or (p_schedule is not null and (new_in<s.scheduled_start_at-interval '24 hours' or new_out>s.scheduled_end_at+interval '24 hours')) then
    raise exception 'Khoảng thời gian phải hợp lệ, đã kết thúc và dài tối đa 24 giờ.' using errcode='22023';
  end if;
  if exists (select from public.employee_requests r where r.employee_id=p_employee
    and (r.status='PENDING' and (r.kind='ADJUSTMENT' or (r.schedule_id=p_schedule and r.kind in ('LEAVE','TEMPORARY_LEAVE','EXCHANGE','REPLACEMENT','RESCHEDULE')))
      and (r.schedule_id=p_schedule or (r.schedule_id is null and r.work_date=p_date)
        or (r.proposed_in<new_out and r.proposed_out>new_in))
      or (r.status='APPROVED' and r.kind='LEAVE' and r.schedule_id=p_schedule))) then
    raise exception 'Có yêu cầu đang chờ xử lý hoặc ca đã được duyệt nghỉ. Vui lòng kiểm tra Trung tâm yêu cầu trước khi bổ sung công.' using errcode='22023';
  end if;
  if (not overtime and p_schedule is not null and new_in is not distinct from old_in and new_out is not distinct from old_out)
    or private.correction_period_conflicts(p_employee,p_schedule,new_in,new_out,overtime) then
    raise exception 'Khoảng giờ này đã được ghi nhận hoặc trùng với một ca làm việc hay nội dung bổ sung khác.' using errcode='23P01';
  end if;
  before_minutes := private.correction_total(p_schedule,old_in,old_out);
  after_minutes := case when overtime then before_minutes+private.correction_credit_minutes(p_schedule,new_in,new_out,true)
    else private.correction_total(p_schedule,new_in,new_out) end;
  if not overtime and previous is not null then update public.attendance_corrections set status='SUPERSEDED' where id=previous; end if;
  insert into public.attendance_corrections(id,employee_id,actor_id,actor_name,actor_role,branch_id,department_id_snapshot,
    work_date,schedule_id,session_id,correction_type,original_in,original_out,previous_in,previous_out,
    proposed_in,proposed_out,previous_minutes,approved_minutes,reason,attachment_path,previous_id)
  values (p_id,p_employee,actor,actor_profile.full_name,actor_profile.role::text,p_branch,department,
    p_date,p_schedule,a.schedule_id,p_type,a.checked_in_at,a.checked_out_at,old_in,old_out,new_in,new_out,
    before_minutes,after_minutes,btrim(p_reason),p_attachment,case when not overtime then previous end) returning * into c;
  perform private.notify_attendance_correction(c,false);
  return c.id;
end;
$$;

create function public.attendance_correction_revoke(p_id uuid,p_reason text)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare
  c public.attendance_corrections%rowtype;
  old_in timestamptz;
  old_out timestamptz;
  new_in timestamptz;
  new_out timestamptz;
  before_minutes integer;
  after_minutes integer;
begin
  if not public.phase3_is_admin() then raise exception 'Chỉ quản trị viên có quyền thu hồi bổ sung công.' using errcode='42501'; end if;
  if coalesce(char_length(btrim(p_reason)),0) not between 1 and 500 then
    raise exception 'Vui lòng nhập lý do thu hồi.' using errcode='22023';
  end if;
  select * into c from public.attendance_corrections where id=p_id;
  if not found then raise exception 'Không tìm thấy nội dung bổ sung công.' using errcode='22023'; end if;
  perform public.phase3_lock_mutation(array[c.employee_id],array[c.branch_id]);
  if not public.phase3_is_admin() then raise exception 'Chỉ quản trị viên có quyền thu hồi bổ sung công.' using errcode='42501'; end if;
  select * into strict c from public.attendance_corrections where id=p_id for update;
  if c.status<>'EFFECTIVE' then raise exception 'Nội dung này đã được thu hồi hoặc thay thế bởi điều chỉnh sau.' using errcode='22023'; end if;
  select start_at,end_at into old_in,old_out from private.correction_regular(c.schedule_id);
  before_minutes := case when c.schedule_id is null then private.correction_credit_minutes(null,c.proposed_in,c.proposed_out,false)
    else private.correction_total(c.schedule_id,old_in,old_out) end;
  if c.schedule_id is not null and c.correction_type<>'OVERTIME' then
    select start_at,end_at into new_in,new_out from private.correction_regular(c.schedule_id,c.id);
    if new_in is not null and new_out is not null
      and private.correction_period_conflicts(c.employee_id,c.schedule_id,new_in,new_out,false,c.id) then
      raise exception 'Không thể thu hồi vì giờ công sau khi tính lại sẽ trùng với một ca hoặc điều chỉnh còn hiệu lực.' using errcode='23P01';
    end if;
  else
    new_in := old_in;
    new_out := old_out;
  end if;
  after_minutes := private.correction_total(c.schedule_id,new_in,new_out,c.id);
  update public.attendance_corrections set status='REVOKED',revoked_by=auth.uid(),revoked_at=clock_timestamp(),
    revoked_by_name=(select full_name from public.profiles where id=auth.uid()),
    revocation_reason=btrim(p_reason),revoked_previous_minutes=before_minutes,revoked_result_minutes=after_minutes
    where id=c.id returning * into c;
  if c.previous_id is not null then update public.attendance_corrections set status='EFFECTIVE' where id=c.previous_id and status='SUPERSEDED'; end if;
  perform private.notify_attendance_correction(c,true);
end;
$$;

create function private.guard_requests_against_corrections()
returns trigger language plpgsql set search_path=pg_catalog as $$
begin
  if (new.kind='ADJUSTMENT' and new.status in ('PENDING','APPROVED')
    or new.kind in ('LEAVE','TEMPORARY_LEAVE','EXCHANGE','REPLACEMENT','RESCHEDULE') and new.status='APPROVED')
    and exists (select from public.attendance_corrections c where c.employee_id=new.employee_id and c.status='EFFECTIVE'
      and (c.schedule_id=new.schedule_id and (new.supplemental_type is distinct from 'OVERTIME'
        or c.proposed_in<new.proposed_out and c.proposed_out>new.proposed_in)
        or new.schedule_id is null and new.work_date=c.work_date and new.proposed_in is null
        or c.proposed_in<new.proposed_out and c.proposed_out>new.proposed_in and new.kind='ADJUSTMENT')) then
    raise exception 'Ca hoặc khoảng giờ đã có bổ sung công có hiệu lực. Vui lòng kiểm tra lịch sử điều chỉnh.' using errcode='23P01';
  end if;
  return new;
end;
$$;
create trigger guard_requests_against_corrections before insert or update of status on public.employee_requests
for each row execute function private.guard_requests_against_corrections();

create function private.guard_schedule_against_corrections()
returns trigger language plpgsql set search_path=pg_catalog as $$
begin
  if tg_op='UPDATE' and (old.employee_id,old.branch_id,old.work_date,old.scheduled_start_at,old.scheduled_end_at,
    old.break_minutes_snapshot,old.status) is not distinct from
    (new.employee_id,new.branch_id,new.work_date,new.scheduled_start_at,new.scheduled_end_at,new.break_minutes_snapshot,new.status) then
    return new;
  end if;
  if exists (select from public.attendance_corrections c where c.status='EFFECTIVE'
    and (c.schedule_id=new.id or (c.employee_id=new.employee_id and new.status='SCHEDULED'
      and c.proposed_in<new.scheduled_end_at and c.proposed_out>new.scheduled_start_at))) then
    raise exception 'Lịch làm việc trùng với nội dung bổ sung công đang có hiệu lực.' using errcode='23P01';
  end if;
  return new;
end;
$$;
create trigger guard_schedule_against_corrections before insert or update on public.work_schedules
for each row execute function private.guard_schedule_against_corrections();

alter view private.checkout_reminder_candidates rename to checkout_reminder_candidates_original;
create view private.checkout_reminder_candidates as
select candidate.* from private.checkout_reminder_candidates_original candidate
where not exists (select from public.attendance_corrections c
  where c.schedule_id=candidate.schedule_id and c.status='EFFECTIVE' and c.correction_type<>'OVERTIME');
revoke all on private.checkout_reminder_candidates from public,anon,authenticated,service_role;

alter function public.shift_push_claim() rename to shift_push_claim_with_checkout;
alter function public.shift_push_claim_with_checkout() set schema private;
revoke all on function private.shift_push_claim_with_checkout() from public,anon,authenticated,service_role;
create function public.shift_push_claim()
returns table(id uuid,token text,payload jsonb)
language plpgsql security definer set search_path=pg_catalog as $$
declare existing_count integer;
begin
  return query select q.id,q.token,q.payload from private.shift_push_claim_with_checkout() q;
  get diagnostics existing_count = row_count;
  return query with eligible as (
    select d.id,e.payload from private.shift_push_deliveries d
    join public.shift_notification_events e on e.user_id=d.user_id and e.id=d.event_id
    join private.shift_push_devices p on p.token=d.token and p.user_id=d.user_id and p.active
    join auth.sessions a on a.id=p.session_id and a.user_id=p.user_id
    left join public.shift_notification_preferences pref on pref.user_id=e.user_id
    where e.payload->>'type'='ATTENDANCE_CORRECTION' and e.created_at>clock_timestamp()-interval '4 minutes'
      and coalesce(pref.enabled,true) and coalesce(pref.changes,true)
      and d.state='QUEUED' and d.next_at<=clock_timestamp() and d.attempts<3
    order by e.created_at,d.id limit least(50,greatest(0,100-existing_count)) for update of d skip locked
  )
  update private.shift_push_deliveries d set state='SENDING',attempts=d.attempts+1,
    claimed_at=clock_timestamp(),next_at=clock_timestamp()+interval '5 minutes'
  from eligible x where d.id=x.id returning d.id,d.token,x.payload;
end;
$$;
revoke all on function public.shift_push_claim() from public,anon,authenticated,service_role;
grant execute on function public.shift_push_claim() to service_role;

revoke all on function private.correction_regular(uuid,uuid),private.correction_period_conflicts(uuid,uuid,timestamptz,timestamptz,boolean,uuid),
  private.correction_credit_minutes(uuid,timestamptz,timestamptz,boolean),private.correction_total(uuid,timestamptz,timestamptz,uuid),
  private.notify_attendance_correction(public.attendance_corrections,boolean),private.guard_requests_against_corrections(),private.guard_schedule_against_corrections(),
  public.attendance_correction_apply(uuid,uuid,uuid,date,uuid,text,timestamptz,timestamptz,text,text,uuid),
  public.attendance_correction_revoke(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.attendance_correction_apply(uuid,uuid,uuid,date,uuid,text,timestamptz,timestamptz,text,text,uuid),
  public.attendance_correction_revoke(uuid,text) to authenticated;

commit;
