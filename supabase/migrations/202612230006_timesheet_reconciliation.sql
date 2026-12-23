begin;

create table private.sheet_reviews (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  month date not null check (isfinite(month) and extract(day from month)=1),
  deadline timestamptz not null check (isfinite(deadline)),
  note text, reminded_at timestamptz, dirty boolean not null default false,
  unique(branch_id,month)
);
create table private.sheet_members (
  review_id uuid references private.sheet_reviews(id),
  employee_id uuid references public.profiles(id),
  revision integer not null default 1,
  snapshot jsonb not null,
  confirmed_at timestamptz,
  needs_extension boolean not null default false,
  primary key(review_id,employee_id)
);
create table private.sheet_feedback (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null, employee_id uuid not null, revision integer not null,
  work_date date not null, shift_id uuid, kind text not null,
  body text not null, attachment text, sent_at timestamptz not null default clock_timestamp(),
  decision text check(decision in ('APPLIED','REJECTED')), reason text,
  correction_id uuid unique references public.attendance_corrections(id),
  decided_at timestamptz, decided_by uuid, escalated boolean not null default false,
  foreign key(review_id,employee_id) references private.sheet_members
);
create unique index sheet_pending on private.sheet_feedback
  (review_id,employee_id,work_date,shift_id,kind) nulls not distinct where decision is null;
create table private.sheet_events (
  id bigint generated always as identity primary key, review_id uuid not null references private.sheet_reviews,
  employee_id uuid, actor uuid default auth.uid(), at timestamptz not null default clock_timestamp(),
  action text not null, details jsonb
);
create table public.sheet_notices (
  id uuid primary key default gen_random_uuid(), recipient uuid not null, branch_id uuid not null,
  month date not null, title text not null, body text not null, feedback_id uuid,
  created_at timestamptz not null default clock_timestamp()
);
create index sheet_notice_inbox on public.sheet_notices(recipient,created_at desc);
alter table private.sheet_reviews enable row level security;
alter table private.sheet_members enable row level security;
alter table private.sheet_feedback enable row level security;
alter table private.sheet_events enable row level security;
alter table public.sheet_notices enable row level security;
revoke all on private.sheet_reviews,private.sheet_members,private.sheet_feedback,private.sheet_events,
  public.sheet_notices from public,anon,authenticated,service_role;
grant select on public.sheet_notices to authenticated;
create policy sheet_notice_read on public.sheet_notices for select to authenticated
  using(recipient=auth.uid() and (feedback_id is null or public.phase3_can_manage_branch(branch_id)));

create function private.sheet_notice(r private.sheet_reviews, recipient uuid, title text, body text default '', feedback uuid default null)
returns void language sql set search_path=pg_catalog as $$
  insert into public.sheet_notices(recipient,branch_id,month,title,body,feedback_id)
    select $2,($1).branch_id,($1).month,$3,concat_ws(' · ',b.name,to_char(($1).month,'MM/YYYY'),nullif($4,'')),$5
    from public.branches b where b.id=($1).branch_id
$$;

-- Compare effective rows, including OT intervals, raw times and timing/absence evidence.
-- The canonical inputs remain the same ones used by the existing closing procedure.
create function private.sheet_sync(rid uuid) returns void language plpgsql set search_path=pg_catalog,pg_temp
set timezone='UTC' as $$
declare r private.sheet_reviews; v record; item private.sheet_members; initial boolean;
begin
  select * into strict r from private.sheet_reviews where id=rid for update;
  if r.dirty then update private.sheet_reviews set dirty=false where id=rid; end if;
  for v in
    with inputs as materialized (
      select t.employee_id,t.row_id,t.source,
        jsonb_build_object('input',to_jsonb(t),'shift',w.shift_name_snapshot,'from',w.scheduled_start_at,
          'to',w.scheduled_end_at,'break',w.break_minutes_snapshot,'offset',w.break_offset_snapshot,'paid',w.break_paid_snapshot,
          'in',a.checked_in_at,'out',a.checked_out_at,'late',a.check_in_timing,'early',a.check_out_timing,
          'absent',coalesce(z.absent,false) and t.zero_credit_reason is not null,
          'permissions',(select jsonb_agg(jsonb_build_array(q.kind,q.proposed_in,q.proposed_out) order by q.id)
            from public.employee_requests q where q.schedule_id=w.id and q.status='APPROVED')) as evidence
      from private.timesheet_inputs(r.month,(r.month+interval '1 month')::date,r.branch_id) t
      left join public.work_schedules w on w.id=t.schedule_id
      left join public.attendance_sessions a on a.schedule_id=w.id
      left join private.timesheet_zero_credit z on z.schedule_id=w.id
    ), grouped as (
      select employee_id,jsonb_agg(evidence order by row_id,source) as snapshot from inputs group by employee_id
    )
    select coalesce(g.employee_id,m.employee_id) as person,coalesce(g.snapshot,'[]') as snapshot,m.revision
    from grouped g full join (select * from private.sheet_members where review_id=rid) m using(employee_id)
    where coalesce(g.snapshot,'[]') is distinct from m.snapshot
  loop
    initial:=v.revision is null;
    insert into private.sheet_members as old(review_id,employee_id,snapshot,needs_extension)
      values(rid,v.person,v.snapshot,clock_timestamp()>=r.deadline)
      on conflict(review_id,employee_id) do update set snapshot=excluded.snapshot,revision=old.revision+1,
        confirmed_at=null,needs_extension=excluded.needs_extension returning * into item;
    insert into private.sheet_events(review_id,employee_id,action,details)
      values(rid,v.person,case when initial then 'ADDED' else 'CHANGED' end,to_jsonb(item));
    perform private.sheet_notice(r,v.person,case when initial then 'Bạn có bảng công cần xác nhận'
      else 'Bảng công thay đổi, cần xác nhận lại' end,r.note);
  end loop;
end $$;

-- Deferred triggers see the final state of a multi-step correction or shift exchange.
create function private.sheet_changed() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare target uuid;
begin
  if not exists(select from private.sheet_reviews) then return null; end if;
  for target in
    with changed as (select to_jsonb(new) as j union select to_jsonb(old)),
    scope as (
      select (j->>'branch_id')::uuid as b,(j->>'work_date')::date as d from changed
      union select w.branch_id,w.work_date from changed join public.work_schedules w
        on w.id in ((j->>'schedule_id')::uuid,(j->>'counterpart_schedule_id')::uuid)
    )
    select distinct r.id from scope s join private.sheet_reviews r on r.branch_id=s.b
      and s.d>=r.month and s.d<r.month+interval '1 month'
    where not exists(select from public.timesheet_periods p where p.branch_id=r.branch_id and p.month=r.month and p.closed)
    order by r.id
  loop
    -- Background jobs cannot call the authenticated credit settings reader.
    if auth.uid() is null then
      update private.sheet_reviews set dirty=true where id=target;
    else
      perform private.sheet_sync(target);
    end if;
  end loop;
  return null;
end $$;
do $$
declare rel regclass;
begin
  foreach rel in array array['public.work_schedules'::regclass,'public.attendance_sessions'::regclass,
    'public.employee_requests'::regclass,'public.attendance_corrections'::regclass,'private.timesheet_zero_credit'::regclass]
  loop
    execute format('create constraint trigger sheet_changed after insert or update or delete on %s
      deferrable initially deferred for each row execute function private.sheet_changed()',rel);
  end loop;
end $$;

-- Both close RPCs insert this history row under the original exclusive period lock.
-- Any failure rolls back the period, history and all snapshot rows together.
create function private.sheet_gate() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare r private.sheet_reviews; person uuid;
begin
  select * into r from private.sheet_reviews where branch_id=new.branch_id and month=new.month for update;
  if new.action='CLOSE' then
    if r.id is null then raise exception 'Cần gửi đối chiếu trước khi chốt.' using errcode='22023'; end if;
    perform private.sheet_sync(r.id);
    if exists(select from private.sheet_feedback where review_id=r.id and decision is null) then
      raise exception 'Còn phản hồi bảng công chưa xử lý.' using errcode='22023';
    end if;
    if exists(select from private.sheet_members where review_id=r.id and needs_extension) then
      raise exception 'Công thay đổi sau hạn. Hãy gia hạn đối chiếu.' using errcode='22023';
    end if;
    if clock_timestamp()<r.deadline and exists(select from private.sheet_members where review_id=r.id and confirmed_at is null) then
      raise exception 'Còn nhân viên chưa xác nhận và chưa hết hạn.' using errcode='22023';
    end if;
    for person in select employee_id from private.sheet_members where review_id=r.id loop
      perform private.sheet_notice(r,person,'Bảng công đã chốt');
    end loop;
  end if;
  if r.id is not null then
    insert into private.sheet_events(review_id,action,details) values(r.id,new.action,jsonb_build_object('version',new.version,
      'members',(select jsonb_agg(jsonb_build_array(employee_id,revision,confirmed_at)) from private.sheet_members where review_id=r.id)));
  end if;
  return new;
end $$;
create trigger sheet_gate before insert on public.timesheet_closing_history for each row execute function private.sheet_gate();

create function public.sheet_dispatch(p_branch uuid,p_month date,p_action text,p_deadline timestamptz default null,p_note text default null)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare r private.sheet_reviews; person uuid; ts timestamptz;
begin
  perform pg_advisory_xact_lock(84373,6);
  ts:=clock_timestamp();
  if public.phase3_is_admin() is not true then raise exception 'Chỉ Admin được gửi đối chiếu.' using errcode='42501'; end if;
  if p_branch is null or p_month is null or not isfinite(p_month) or extract(day from p_month)<>1
    or p_month>(ts at time zone 'Asia/Ho_Chi_Minh')::date or length(p_note)>500 then raise exception 'Kỳ công hoặc ghi chú không hợp lệ.'; end if;
  perform private.timesheet_assert_open(p_branch,p_month);
  select * into r from private.sheet_reviews where branch_id=p_branch and month=p_month for update;
  if p_action='SEND' then
    if r.id is not null then raise exception 'Đã gửi đối chiếu.'; end if;
    if exists(select from private.timesheet_issues(p_branch,p_month)) or exists(
      select from public.work_schedules w join public.attendance_sessions a on a.schedule_id=w.id
      where w.branch_id=p_branch and w.work_date>=p_month and w.work_date<p_month+interval '1 month' and a.state='OPEN')
      then raise exception 'Hãy xử lý các ca và yêu cầu tồn đọng trước khi gửi.'; end if;
    insert into private.sheet_reviews(branch_id,month,deadline,note)
      values(p_branch,p_month,coalesce(p_deadline,clock_timestamp()+interval '48 hours'),nullif(btrim(p_note),'')) returning * into r;
    if r.deadline<=clock_timestamp() then raise exception 'Hạn phản hồi phải ở tương lai.'; end if;
    perform private.sheet_sync(r.id);
  elsif r.id is null then raise exception 'Chưa gửi đối chiếu.';
  elsif p_action in ('EXTEND','REMIND') then
    perform private.sheet_sync(r.id);
    if p_action='EXTEND' then
      if p_deadline is null or not isfinite(p_deadline) or p_deadline<=greatest(ts,r.deadline) then raise exception 'Chọn hạn mới muộn hơn.'; end if;
      update private.sheet_reviews set deadline=p_deadline where id=r.id returning * into r;
      update private.sheet_members set needs_extension=false where review_id=r.id and needs_extension;
    else
      if r.deadline<=ts then raise exception 'Hãy gia hạn trước khi nhắc.'; end if;
      if r.reminded_at>ts-interval '1 minute' then raise exception 'Vừa gửi nhắc nhở. Vui lòng chờ một phút.'; end if;
      update private.sheet_reviews set reminded_at=ts where id=r.id;
    end if;
    for person in select m.employee_id from private.sheet_members m where m.review_id=r.id and m.confirmed_at is null
      and (p_action='EXTEND' or not exists(select from private.sheet_feedback f where f.review_id=r.id and f.employee_id=m.employee_id and f.decision is null))
    loop perform private.sheet_notice(r,person,case when p_action='EXTEND' then 'Đã gia hạn đối chiếu' else 'Nhắc xác nhận bảng công' end,
      to_char(r.deadline at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI')); end loop;
  else raise exception 'Thao tác không hợp lệ.'; end if;
  insert into private.sheet_events(review_id,action,details) values(r.id,p_action,to_jsonb(r));
end $$;

create function private.sheet_alert(r private.sheet_reviews, f private.sheet_feedback)
returns void language plpgsql set search_path=pg_catalog as $$
declare who uuid;
begin
  for who in select p.id from public.profiles p where p.id<>f.employee_id and (p.role='ADMIN' or
    (not f.escalated and p.role='MANAGER' and exists(select from public.branch_assignments a
      join public.employees e on e.user_id=a.user_id join public.branches b on b.id=a.branch_id
      where a.user_id=p.id and a.branch_id=r.branch_id and a.ended_at is null and e.is_active and b.is_active
        and a.assigned_at<=(now() at time zone 'Asia/Ho_Chi_Minh')::date)))
  loop perform private.sheet_notice(r,who,'Phản hồi bảng công',to_char(f.work_date,'DD/MM'),f.id); end loop;
end $$;

create function public.sheet_reply(p_review uuid,p_revision integer,p_feedback jsonb default null)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare r private.sheet_reviews; m private.sheet_members; f private.sheet_feedback; who uuid:=auth.uid();
begin
  perform pg_advisory_xact_lock(84373,6);
  select * into r from private.sheet_reviews where id=p_review;
  if who is null or not exists(select from private.sheet_members where review_id=p_review and employee_id=who)
    then raise exception 'Không có quyền đối chiếu.' using errcode='42501'; end if;
  perform private.timesheet_assert_open(r.branch_id,r.month);
  perform private.sheet_sync(r.id);
  select * into strict m from private.sheet_members where review_id=r.id and employee_id=who;
  if m.revision is distinct from p_revision or m.confirmed_at is not null then
    raise exception 'Bảng công đã thay đổi hoặc đã xác nhận. Hãy tải lại.' using errcode='40001';
  end if;
  if clock_timestamp()>=r.deadline or m.needs_extension then raise exception 'Đã hết hạn đối chiếu.' using errcode='22023'; end if;
  if p_feedback is null then
    if exists(select from private.sheet_feedback where review_id=r.id and employee_id=who and decision is null) then
      raise exception 'Vẫn còn phản hồi chưa xử lý.' using errcode='22023'; end if;
    update private.sheet_members set confirmed_at=clock_timestamp() where review_id=r.id and employee_id=who returning * into m;
    insert into private.sheet_events(review_id,employee_id,action,details) values(r.id,who,'CONFIRM',to_jsonb(m));
    return;
  end if;
  f.work_date:=(p_feedback->>'date')::date;
  f.shift_id:=(p_feedback->>'shift')::uuid;
  f.kind:=p_feedback->>'kind';
  f.body:=btrim(p_feedback->>'body');
  f.attachment:=p_feedback->>'attachment';
  if f.work_date is null or f.work_date<r.month or f.work_date>=r.month+interval '1 month'
    or coalesce(f.kind,'') not in ('HOURS','CLOCK','OT','ABSENCE','BREAK','MISSING','OTHER')
    or coalesce(f.body,'') !~ '[^[:space:]]' or length(f.body)>500
    or (f.shift_id is null and f.kind<>'MISSING') or (f.shift_id is not null and (f.kind='MISSING' or not exists(
      select from jsonb_array_elements(m.snapshot) x where (x->'input'->>'row_id')::uuid=f.shift_id
        and x->'input'->>'source'<>'OVERTIME' and (x->'input'->>'work_date')::date=f.work_date)))
    or (f.attachment is not null and (split_part(f.attachment,'/',1)<>who::text or not exists(
      select from storage.objects where bucket_id='request-attachments' and name=f.attachment)))
    then raise exception 'Kiểm tra ngày, ca, nội dung và minh chứng.' using errcode='22023'; end if;
  insert into private.sheet_feedback(review_id,employee_id,revision,work_date,shift_id,kind,body,attachment,escalated)
    values(r.id,who,m.revision,f.work_date,f.shift_id,f.kind,f.body,f.attachment,
      not exists(select from public.profiles where id=who and role='EMPLOYEE'))
    on conflict do nothing returning * into f;
  if not found then raise exception 'Vấn đề này đã có phản hồi đang chờ.' using errcode='23505'; end if;
  insert into private.sheet_events(review_id,employee_id,action,details) values(r.id,who,'FEEDBACK',to_jsonb(f));
  perform private.sheet_alert(r,f);
end $$;

-- An accepted report and its actual correction commit together.
create function public.sheet_decide(p_id uuid,p_action text,p_reason text default null,p_change jsonb default null)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare r private.sheet_reviews; f private.sheet_feedback; cid uuid; target uuid; admin boolean:=public.phase3_is_admin();
begin
  perform pg_advisory_xact_lock(84373,6);
  select * into f from private.sheet_feedback where id=p_id for update;
  select * into r from private.sheet_reviews where id=f.review_id;
  if auth.uid() is null or r.id is null or public.phase3_can_manage_branch(r.branch_id) is not true or auth.uid()=f.employee_id
    or (admin is not true and (f.escalated or not exists(select from public.profiles where id=f.employee_id and role='EMPLOYEE')))
    then raise exception 'Không có quyền xử lý phản hồi này.' using errcode='42501'; end if;
  perform private.timesheet_assert_open(r.branch_id,r.month);
  if f.decision is not null then raise exception 'Phản hồi đã được xử lý.' using errcode='40001'; end if;
  if p_action='ESCALATE' and not admin then
    update private.sheet_feedback set escalated=true where id=f.id returning * into f;
    perform private.sheet_alert(r,f);
  elsif p_action='REJECTED' then
    if coalesce(p_reason,'') !~ '[^[:space:]]' or length(p_reason)>500 then raise exception 'Vui lòng nhập lý do từ chối.' using errcode='22023'; end if;
    perform private.sheet_notice(r,f.employee_id,'Phản hồi bảng công bị từ chối',p_reason);
  elsif p_action='APPLIED' then
    select id into target from public.work_schedules where id=f.shift_id and employee_id=f.employee_id
      and branch_id=r.branch_id and work_date=f.work_date;
    if (p_change->>'p_schedule')::uuid is distinct from target or (p_change->>'p_date')::date is distinct from f.work_date
      or (p_change->>'p_employee')::uuid is distinct from f.employee_id or (p_change->>'p_branch')::uuid is distinct from r.branch_id
      or exists(select from public.attendance_corrections where id=(p_change->>'p_id')::uuid)
      then raise exception 'Dữ liệu điều chỉnh không khớp.' using errcode='22023'; end if;
    if f.shift_id is not null and target is null then
      if admin is not true or not exists(select from public.attendance_corrections where id=f.shift_id
        and schedule_id is null and status='EFFECTIVE' and employee_id=f.employee_id
        and branch_id=r.branch_id and work_date=f.work_date) then
        raise exception 'Ca bổ sung này không thể thay thế trực tiếp.' using errcode='42501';
      end if;
      perform public.attendance_correction_revoke(f.shift_id,p_change->>'p_reason');
    end if;
    cid:=public.attendance_correction_apply((p_change->>'p_id')::uuid,f.employee_id,r.branch_id,f.work_date,target,
      p_change->>'p_type',(p_change->>'p_in')::timestamptz,(p_change->>'p_out')::timestamptz,p_change->>'p_reason',
      p_change->>'p_attachment',(p_change->>'p_expected')::uuid);
    if not exists(select from public.attendance_corrections where id=cid and status='EFFECTIVE' and actor_id=auth.uid()
      and employee_id=f.employee_id and branch_id=r.branch_id and work_date=f.work_date and schedule_id is not distinct from target)
      then raise exception 'Điều chỉnh chưa có hiệu lực.'; end if;
    perform private.sheet_sync(r.id);
    perform private.sheet_notice(r,f.employee_id,'Đã xử lý phản hồi. Hãy kiểm tra và xác nhận lại.');
  else raise exception 'Thao tác không hợp lệ.'; end if;
  if p_action<>'ESCALATE' then
    update private.sheet_feedback set decision=p_action,reason=case when p_action='REJECTED' then btrim(p_reason) end,
      correction_id=cid,decided_at=clock_timestamp(),decided_by=auth.uid() where id=p_id returning * into f;
  end if;
  insert into private.sheet_events(review_id,employee_id,action,details) values(r.id,f.employee_id,p_action,to_jsonb(f));
end $$;

create function public.sheet_read(p_branch uuid default null,p_month date default null,p_manage boolean default false)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare rid uuid;
begin
  for rid in select r.id from private.sheet_reviews r where r.dirty
    and (p_branch is null or r.branch_id=p_branch) and (p_month is null or r.month=p_month)
    and (public.phase3_can_manage_branch(r.branch_id) or exists(
      select from private.sheet_members m where m.review_id=r.id and m.employee_id=auth.uid())) order by r.id
  loop
    perform pg_advisory_xact_lock(84373,6);
    if not exists(select from private.sheet_reviews r join public.timesheet_periods p using(branch_id,month)
      where r.id=rid and p.closed) then perform private.sheet_sync(rid); end if;
  end loop;
  return (select jsonb_build_object('now',clock_timestamp(),'reviews',coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'branch',r.branch_id,'name',b.name,'month',r.month,'note',r.note,'deadline',r.deadline,
    'closed',coalesce(p.closed,false),'members',coalesce((
      select jsonb_agg(jsonb_build_object('employee',m.employee_id,'revision',m.revision,'confirmed',m.confirmed_at,
        'extend',m.needs_extension,'pending',exists(select from private.sheet_feedback f where f.review_id=r.id
           and f.employee_id=m.employee_id and f.decision is null)))
      from private.sheet_members m where m.review_id=r.id and (p_manage or m.employee_id=auth.uid())
    ),'[]')) order by r.month desc,r.deadline desc),'[]'))
  from private.sheet_reviews r join public.branches b on b.id=r.branch_id
  left join public.timesheet_periods p on p.branch_id=r.branch_id and p.month=r.month
  where (p_branch is null or r.branch_id=p_branch) and (p_month is null or r.month=p_month)
    and (case when p_manage then public.phase3_can_manage_branch(r.branch_id)
      else exists(select from private.sheet_members m where m.review_id=r.id and m.employee_id=auth.uid()) end));
end $$;

create function public.sheet_inbox(p_id uuid default null) returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select coalesce(jsonb_agg(to_jsonb(f)||jsonb_build_object('branch',r.branch_id,'branchName',b.name,
    'name',coalesce(p.full_name,e.employee_code),'code',e.employee_code,'month',r.month,
    'adminOnly',f.escalated or p.role<>'EMPLOYEE') order by f.sent_at),'[]')
  from private.sheet_feedback f join private.sheet_reviews r on r.id=f.review_id
  join public.branches b on b.id=r.branch_id join public.profiles p on p.id=f.employee_id
  left join public.employees e on e.user_id=p.id
  where (f.decision is null or f.id=p_id) and f.employee_id<>auth.uid() and public.phase3_can_manage_branch(r.branch_id)
$$;

create function public.sheet_file_allowed(p_path text) returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select exists(select from private.sheet_feedback f join private.sheet_reviews r on r.id=f.review_id
    where f.attachment=p_path and (f.employee_id=auth.uid() or public.phase3_can_manage_branch(r.branch_id)))
$$;
create policy sheet_feedback_file on storage.objects for select to authenticated
  using(bucket_id='request-attachments' and public.sheet_file_allowed(name));

revoke all on function private.sheet_notice(private.sheet_reviews,uuid,text,text,uuid),
  private.sheet_sync(uuid),private.sheet_changed(),private.sheet_gate(),private.sheet_alert(private.sheet_reviews,private.sheet_feedback),
  public.sheet_dispatch(uuid,date,text,timestamptz,text),public.sheet_reply(uuid,integer,jsonb),
  public.sheet_decide(uuid,text,text,jsonb),public.sheet_read(uuid,date,boolean),public.sheet_inbox(uuid),public.sheet_file_allowed(text)
  from public,anon,authenticated,service_role;
grant execute on function public.sheet_dispatch(uuid,date,text,timestamptz,text),public.sheet_reply(uuid,integer,jsonb),
  public.sheet_decide(uuid,text,text,jsonb),public.sheet_read(uuid,date,boolean),public.sheet_inbox(uuid),public.sheet_file_allowed(text)
  to authenticated;
commit;
