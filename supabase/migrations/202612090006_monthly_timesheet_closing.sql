begin;

create table public.timesheet_periods (
  branch_id uuid not null references public.branches(id),
  month date not null check (isfinite(month) and extract(day from month)=1),
  version integer not null check (version>0),
  closed boolean not null,
  primary key (branch_id,month)
);

create table public.timesheet_closing_history (
  branch_id uuid not null,
  month date not null,
  version integer not null,
  action text not null check (action in ('CLOSE','UNLOCK')),
  actor_id uuid not null references public.profiles(id),
  actor_name text,
  occurred_at timestamptz not null default clock_timestamp(),
  note text check (char_length(note)<=500),
  credited_minutes integer not null,
  primary key (branch_id,month,version,action),
  foreign key (branch_id,month) references public.timesheet_periods(branch_id,month),
  check (action='CLOSE' or coalesce(char_length(btrim(note)),0)>0)
);

create table public.timesheet_snapshot_rows (
  branch_id uuid not null,
  month date not null,
  version integer not null,
  closing_action text generated always as ('CLOSE'::text) stored,
  row_id uuid not null,
  employee_id uuid not null references public.profiles(id),
  work_date date not null,
  scheduled_minutes integer not null,
  supplemental_minutes integer not null,
  adjusted_minutes integer not null,
  overtime_minutes integer not null,
  credited_minutes integer not null,
  effective_in timestamptz,
  effective_out timestamptz,
  credited_ranges tstzmultirange not null,
  zero_credit_reason text,
  primary key (branch_id,month,version,row_id),
  foreign key (branch_id,month,version,closing_action)
    references public.timesheet_closing_history(branch_id,month,version,action)
);
create index timesheet_snapshot_employee_date on public.timesheet_snapshot_rows(employee_id,work_date);
create index timesheet_snapshot_date on public.timesheet_snapshot_rows(work_date,branch_id);

create table private.timesheet_zero_credit (
  schedule_id uuid primary key references public.work_schedules(id),
  source_state jsonb not null,
  actor_id uuid not null references public.profiles(id),
  confirmed_at timestamptz not null default clock_timestamp(),
  reason text not null check (char_length(btrim(reason)) between 1 and 500)
);

alter table public.timesheet_periods enable row level security;
alter table public.timesheet_closing_history enable row level security;
alter table public.timesheet_snapshot_rows enable row level security;
revoke all on public.timesheet_periods,public.timesheet_closing_history,public.timesheet_snapshot_rows,private.timesheet_zero_credit
  from public,anon,authenticated,service_role;
grant select on public.timesheet_periods,public.timesheet_closing_history,public.timesheet_snapshot_rows to authenticated;
create policy timesheet_snapshot_read on public.timesheet_snapshot_rows for select to authenticated
using (employee_id=(select auth.uid()) or public.phase3_can_manage_branch(branch_id));
create policy timesheet_period_read on public.timesheet_periods for select to authenticated
using (public.phase3_can_manage_branch(branch_id) or exists (
  select from public.timesheet_snapshot_rows r where r.branch_id=timesheet_periods.branch_id and r.month=timesheet_periods.month
    and r.employee_id=(select auth.uid())
));
create policy timesheet_history_read on public.timesheet_closing_history for select to authenticated
using (public.phase3_can_manage_branch(branch_id));

create view public.timesheet_finalized_rows with (security_invoker=true) as
select r.* from public.timesheet_snapshot_rows r join public.timesheet_periods p
  on (p.branch_id,p.month,p.version)=(r.branch_id,r.month,r.version) where p.closed;
revoke all on public.timesheet_finalized_rows from public,anon,authenticated,service_role;
grant select on public.timesheet_finalized_rows to authenticated;

-- Attendance writers share this transaction lock. Closing takes it exclusively so
-- the validation and snapshot see a stable set of inputs, including adjacent branches.
create function private.timesheet_write_lock()
returns void language sql set search_path=pg_catalog as $$
  select pg_advisory_xact_lock_shared(84373,6);
$$;

create function private.timesheet_assert_open(p_branch uuid,p_date date)
returns void language plpgsql set search_path=pg_catalog as $$
begin
  if exists (select from public.timesheet_periods where branch_id=p_branch
    and month=date_trunc('month',p_date::timestamp)::date and closed) then
    raise exception 'Bảng công tháng này đã chốt. Quản trị viên cần mở khóa trước khi thay đổi.' using errcode='55000';
  end if;
end;
$$;

create function private.timesheet_assert_schedule_open(p_schedule uuid)
returns void language sql set search_path=pg_catalog as $$
  select private.timesheet_assert_open(w.branch_id,w.work_date) from public.work_schedules w where w.id=p_schedule;
$$;

create function private.timesheet_guard_write()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare
  before_row jsonb;
  after_row jsonb;
  item jsonb;
  from_at timestamptz;
  to_at timestamptz;
begin
  if tg_op<>'INSERT' then before_row:=to_jsonb(old); end if;
  if tg_op<>'DELETE' then after_row:=to_jsonb(new); end if;
  if tg_table_name='work_schedules' and tg_op='UPDATE' then
    if (old.employee_id,old.branch_id,old.work_date,old.shift_id,old.scheduled_start_at,old.scheduled_end_at,
        old.break_minutes_snapshot,old.status,old.department_id_snapshot)
      is not distinct from
       (new.employee_id,new.branch_id,new.work_date,new.shift_id,new.scheduled_start_at,new.scheduled_end_at,
        new.break_minutes_snapshot,new.status,new.department_id_snapshot) then return new; end if;
  end if;
  perform private.timesheet_write_lock();
  foreach item in array array[before_row,after_row] loop
    if item is null then continue; end if;
    if tg_table_name='employee_requests' and item->>'status'='REJECTED' then continue; end if;
    perform private.timesheet_assert_open((item->>'branch_id')::uuid,(item->>'work_date')::date);
    perform private.timesheet_assert_schedule_open((item->>'schedule_id')::uuid);
    perform private.timesheet_assert_schedule_open((item->>'counterpart_schedule_id')::uuid);
  end loop;
  if (tg_table_name='employee_requests' and after_row->>'status' in ('PENDING','APPROVED') and after_row->>'kind'='ADJUSTMENT')
    or (tg_table_name='attendance_corrections' and after_row->>'status'='EFFECTIVE') then
    from_at:=(after_row->>'proposed_in')::timestamptz;
    to_at:=(after_row->>'proposed_out')::timestamptz;
  elsif tg_table_name='attendance_sessions' then
    from_at:=(after_row->>'checked_in_at')::timestamptz;
    to_at:=coalesce((after_row->>'checked_out_at')::timestamptz,from_at+interval '1 microsecond');
  elsif tg_table_name='work_schedules' and after_row->>'status'='SCHEDULED' then
    from_at:=(after_row->>'scheduled_start_at')::timestamptz;
    to_at:=(after_row->>'scheduled_end_at')::timestamptz;
  end if;
  if from_at is not null and to_at>from_at and exists (
    select from public.timesheet_snapshot_rows r join public.timesheet_periods p
      on (p.branch_id,p.month,p.version)=(r.branch_id,r.month,r.version) and p.closed
    where r.employee_id=(after_row->>'employee_id')::uuid and r.credited_ranges && tstzrange(from_at,to_at,'[)')
  ) then
    raise exception 'Khoảng thời gian trùng với giờ công đã chốt.' using errcode='55000';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;

create trigger timesheet_guard_schedule before insert or update or delete on public.work_schedules
  for each row execute function private.timesheet_guard_write();
create trigger timesheet_guard_session before insert or update or delete on public.attendance_sessions
  for each row execute function private.timesheet_guard_write();
create trigger timesheet_guard_request before insert or update or delete on public.employee_requests
  for each row execute function private.timesheet_guard_write();
create trigger timesheet_guard_correction before insert or update or delete on public.attendance_corrections
  for each row execute function private.timesheet_guard_write();

create function private.timesheet_zero_state(w public.work_schedules, a public.attendance_sessions)
returns jsonb language sql stable set search_path=pg_catalog as $$
  select jsonb_build_array(w.employee_id,w.branch_id,w.work_date,w.shift_id,w.scheduled_start_at,w.scheduled_end_at,
    w.break_minutes_snapshot,a.state,a.checked_in_at,a.checked_out_at,
    (select jsonb_agg(c.id order by c.id) from public.attendance_corrections c where c.schedule_id=w.id and c.status='EFFECTIVE'),
    (select jsonb_agg(r.id order by r.id) from public.employee_requests r where r.schedule_id=w.id and r.status='APPROVED'));
$$;

create function private.timesheet_inputs(p_start date,p_end date,p_branch uuid default null)
returns table(row_id uuid, employee_id uuid, branch_id uuid, work_date date, schedule_id uuid,
  source text, leave_approved boolean, session_state text, start_at timestamptz,end_at timestamptz,
  scheduled_minutes integer, supplemental_minutes integer, adjusted_minutes integer, overtime_seconds numeric,
  regular_minutes integer, zero_credit_reason text)
language sql stable set search_path=pg_catalog as $$
  with scheduled as (
    select w.*,a.state as session_state, x.start_at,x.end_at,
      exists(select from public.employee_requests l where l.schedule_id=w.id and l.status='APPROVED' and l.kind='LEAVE') as leave_approved,
      c.correction_type,
      exists(select from public.employee_requests r where r.schedule_id=w.id and r.status='APPROVED' and r.kind='ADJUSTMENT'
        and r.supplemental_type is distinct from 'OVERTIME') as supplemental,
      z.reason as zero_reason
    from public.work_schedules w
    left join public.attendance_sessions a on a.schedule_id=w.id
    left join lateral private.correction_regular(w.id) x on true
    left join public.attendance_corrections c on c.schedule_id=w.id and c.status='EFFECTIVE' and c.correction_type<>'OVERTIME'
    left join private.timesheet_zero_credit z on z.schedule_id=w.id and z.source_state=private.timesheet_zero_state(w,a)
    where w.work_date>=p_start and w.work_date<p_end and (p_branch is null or w.branch_id=p_branch)
      and (w.status='SCHEDULED' or exists(select from public.employee_requests l
        where l.schedule_id=w.id and l.kind='LEAVE' and l.status='APPROVED'))
  ), extra as (
    select r.id,r.employee_id,r.branch_id,coalesce(w.work_date,r.work_date) as work_date,r.schedule_id,
      r.proposed_in,r.proposed_out,r.supplemental_type='OVERTIME' as overtime
    from public.employee_requests r left join public.work_schedules w on w.id=r.schedule_id
    where r.status='APPROVED' and r.kind='ADJUSTMENT' and (r.schedule_id is null or r.supplemental_type='OVERTIME')
    union all
    select c.id,c.employee_id,c.branch_id,c.work_date,c.schedule_id,c.proposed_in,c.proposed_out,c.correction_type='OVERTIME'
    from public.attendance_corrections c where c.status='EFFECTIVE' and (c.schedule_id is null or c.correction_type='OVERTIME')
  )
  select w.id,w.employee_id,w.branch_id,w.work_date,w.id,'SCHEDULE',w.leave_approved,w.session_state,
    case when not w.leave_approved then w.start_at end,case when not w.leave_approved then w.end_at end,
    greatest(0,floor(extract(epoch from w.scheduled_end_at-w.scheduled_start_at)/60)::integer-w.break_minutes_snapshot),
    case when (w.supplemental or w.correction_type is not null) and w.correction_type is distinct from 'CORRECTION' then m.minutes else 0 end,
    case when w.correction_type='CORRECTION' then m.minutes else 0 end,
    0::numeric,m.minutes,case when w.start_at is null or w.end_at is null then w.zero_reason end
  from scheduled w cross join lateral (select case when w.leave_approved then 0
    else private.correction_credit_minutes(w.id,w.start_at,w.end_at,false) end as minutes) m
  union all
  select x.id,x.employee_id,x.branch_id,x.work_date,x.schedule_id,case when x.schedule_id is null then 'UNASSIGNED' else 'OVERTIME' end,
    false,null,x.proposed_in,x.proposed_out,0,
    case when not x.overtime then floor(extract(epoch from x.proposed_out-x.proposed_in)/60)::integer else 0 end,
    0,case when x.overtime then extract(epoch from x.proposed_out-x.proposed_in) - coalesce((
      select greatest(0,extract(epoch from least(x.proposed_out,r.proposed_out)-greatest(x.proposed_in,r.proposed_in)))
      from public.employee_requests r where r.schedule_id=x.schedule_id and r.kind='TEMPORARY_LEAVE' and r.status='APPROVED'
    ),0) else 0 end,
    case when not x.overtime then floor(extract(epoch from x.proposed_out-x.proposed_in)/60)::integer else 0 end,null
  from extra x where x.work_date>=p_start and x.work_date<p_end and (p_branch is null or x.branch_id=p_branch)
    and (x.schedule_id is null or exists(select from scheduled w where w.id=x.schedule_id and not w.leave_approved));
$$;

create function private.timesheet_issues(p_branch uuid,p_month date)
returns table(kind text, record_id uuid, work_date date)
language sql stable set search_path=pg_catalog as $$
  with target as materialized (
    select * from private.timesheet_inputs(p_month,(p_month+interval '1 month')::date,p_branch)
  ), nearby as materialized (
    select * from private.timesheet_inputs(p_month-3,(p_month+interval '1 month')::date+3)
  )
  select 'OPEN',t.schedule_id,t.work_date from target t where t.source='SCHEDULE' and t.session_state='OPEN'
  union all
  select 'UNFINISHED',t.schedule_id,t.work_date from target t join public.work_schedules w on w.id=t.schedule_id
    where t.source='SCHEDULE' and not t.leave_approved and t.session_state is distinct from 'OPEN'
      and w.scheduled_end_at>now() and t.end_at is null
  union all
  select 'MISSING',t.schedule_id,t.work_date from target t where t.source='SCHEDULE' and not t.leave_approved
    and t.session_state is distinct from 'OPEN' and (t.start_at is null or t.end_at is null) and t.zero_credit_reason is null
    and exists(select from public.work_schedules w where w.id=t.schedule_id and w.scheduled_end_at<=now())
  union all
  select 'PENDING',r.id,coalesce(affected.work_date,r.work_date) from public.employee_requests r
  left join lateral (select w.work_date from public.work_schedules w where w.branch_id=p_branch
    and w.id in (r.schedule_id,r.counterpart_schedule_id) and w.work_date>=p_month
    and w.work_date<(p_month+interval '1 month')::date order by w.work_date limit 1) affected on true
  where r.status='PENDING' and (affected.work_date is not null or (r.branch_id=p_branch and r.work_date>=p_month
    and r.work_date<(p_month+interval '1 month')::date))
  union all
  select distinct 'OVERLAP',coalesce(t.schedule_id,t.row_id),t.work_date from target t join nearby n
    on n.employee_id=t.employee_id and (n.row_id,n.source)<>(t.row_id,t.source)
      and n.start_at<t.end_at and (n.end_at>t.start_at or (n.session_state='OPEN' and exists (
        select from public.attendance_sessions a where a.schedule_id=n.schedule_id and a.checkout_deadline_at>t.start_at)));
$$;

create function public.timesheet_review(p_branch uuid,p_month date)
returns table(kind text,record_id uuid,work_date date,target text)
language plpgsql security definer set search_path=pg_catalog as $$
begin
  if not public.phase3_can_manage_branch(p_branch) then raise exception 'Bạn không có quyền xem bảng công chi nhánh.' using errcode='42501'; end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month)<>1 then
    raise exception 'Tháng tính công không hợp lệ.' using errcode='22023';
  end if;
  return query select i.*,case when i.kind='PENDING' then 'REQUEST'
    when exists(select from public.work_schedules w where w.id=i.record_id) then 'SHIFT'
    when exists(select from public.attendance_corrections c where c.id=i.record_id) then 'CORRECTION' else 'REQUEST' end
    from private.timesheet_issues(p_branch,p_month) i;
end;
$$;

create function public.timesheet_confirm_zero(p_schedule uuid,p_reason text)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare
  w public.work_schedules%rowtype;
  a public.attendance_sessions%rowtype;
  x record;
begin
  if not public.phase3_is_admin() then raise exception 'Chỉ quản trị viên có thể xác nhận không tính công.' using errcode='42501'; end if;
  if coalesce(char_length(btrim(p_reason)),0) not between 1 and 500 then
    raise exception 'Vui lòng nhập lý do không tính công.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(84373,6);
  select * into w from public.work_schedules where id=p_schedule;
  if not found or w.status<>'SCHEDULED' or w.scheduled_end_at>=clock_timestamp() then
    raise exception 'Ca làm việc chưa đủ điều kiện xác nhận không tính công.' using errcode='22023';
  end if;
  perform private.timesheet_assert_open(w.branch_id,w.work_date);
  select * into a from public.attendance_sessions where schedule_id=w.id;
  select * into x from private.timesheet_inputs(w.work_date,w.work_date+1,w.branch_id) t where t.row_id=w.id and t.source='SCHEDULE';
  if a.state='OPEN' or x.leave_approved or (x.start_at is not null and x.end_at is not null)
    or exists(select from public.employee_requests r where r.status='PENDING'
      and (r.schedule_id=w.id or r.counterpart_schedule_id=w.id or
        (r.schedule_id is null and r.employee_id=w.employee_id and r.branch_id=w.branch_id and r.work_date=w.work_date))) then
    raise exception 'Hãy xử lý ca mở hoặc yêu cầu đang chờ trước khi xác nhận.' using errcode='22023';
  end if;
  insert into private.timesheet_zero_credit(schedule_id,source_state,actor_id,reason)
  values(w.id,private.timesheet_zero_state(w,a),auth.uid(),btrim(p_reason))
  on conflict(schedule_id) do update set source_state=excluded.source_state,actor_id=excluded.actor_id,
    reason=excluded.reason,confirmed_at=clock_timestamp();
end;
$$;

create function public.timesheet_set_closed(p_branch uuid,p_month date,p_close boolean,p_expected_version integer,p_note text,p_expected_totals jsonb)
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare
  previous public.timesheet_periods%rowtype;
  next_version integer;
  totals jsonb;
  actor text;
  blockers jsonb;
begin
  if not public.phase3_is_admin() then raise exception 'Chỉ quản trị viên có thể chốt hoặc mở khóa bảng công.' using errcode='42501'; end if;
  if p_branch is null or p_month is null or not isfinite(p_month) or extract(day from p_month)<>1 or p_close is null
    or coalesce(char_length(btrim(p_note)),0)>500 or (not p_close and coalesce(char_length(btrim(p_note)),0)=0) then
    raise exception 'Kiểm tra tháng tính công và lý do mở khóa.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(84373,6);
  select full_name into actor from public.profiles where id=auth.uid() and role='ADMIN' for share;
  if not found then raise exception 'Quyền quản trị đã thay đổi.' using errcode='42501'; end if;
  select * into previous from public.timesheet_periods where branch_id=p_branch and month=p_month;
  if coalesce(previous.version,0) is distinct from p_expected_version or coalesce(previous.closed,false)=p_close then
    raise exception 'Trạng thái bảng công đã thay đổi. Hãy tải lại trước khi xác nhận.' using errcode='40001';
  end if;
  if not p_close then
    insert into public.timesheet_closing_history(branch_id,month,version,action,actor_id,actor_name,note,credited_minutes)
    select p_branch,p_month,previous.version,'UNLOCK',auth.uid(),actor,btrim(p_note),h.credited_minutes
      from public.timesheet_closing_history h where (h.branch_id,h.month,h.version,h.action)=(p_branch,p_month,previous.version,'CLOSE');
    update public.timesheet_periods set closed=false where branch_id=p_branch and month=p_month;
    return previous.version;
  end if;
  if p_month+interval '1 month'>(clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date then
    raise exception 'Chỉ có thể chốt sau khi tháng tính công kết thúc.' using errcode='22023';
  end if;
  select jsonb_object_agg(i.kind,i.count) into blockers from (
    select kind,count(*) from private.timesheet_issues(p_branch,p_month) group by kind
  ) i;
  if blockers is not null then
    raise exception 'Chưa thể chốt. Có % ca mở hoặc chưa kết thúc, % ca thiếu chấm công, % yêu cầu đang chờ, % khoảng giờ trùng.',
      coalesce((blockers->>'OPEN')::integer,0)+coalesce((blockers->>'UNFINISHED')::integer,0),
      coalesce(blockers->>'MISSING','0'),coalesce(blockers->>'PENDING','0'),
      coalesce(blockers->>'OVERLAP','0') using errcode='22023';
  end if;
  next_version:=coalesce(previous.version,0)+1;
  insert into public.timesheet_periods(branch_id,month,version,closed) values(p_branch,p_month,next_version,true)
  on conflict(branch_id,month) do update set version=excluded.version,closed=true;
  with inputs as materialized (select * from private.timesheet_inputs(p_month,(p_month+interval '1 month')::date,p_branch)),
  credits as materialized (
    select t.*,floor((t.overtime_seconds+coalesce((select sum(o.overtime_seconds) from inputs o
      where o.schedule_id=t.row_id and o.source='OVERTIME'),0))/60)::integer as overtime
    from inputs t where t.source<>'OVERTIME'
  ), history as (
    insert into public.timesheet_closing_history(branch_id,month,version,action,actor_id,actor_name,note,credited_minutes)
    select p_branch,p_month,next_version,'CLOSE',auth.uid(),actor,nullif(btrim(p_note),''),
      coalesce(sum(c.regular_minutes+c.overtime),0)::integer from credits c returning credited_minutes
  ), snapshot as (
    insert into public.timesheet_snapshot_rows(branch_id,month,version,row_id,employee_id,work_date,scheduled_minutes,
      supplemental_minutes,adjusted_minutes,overtime_minutes,credited_minutes,effective_in,effective_out,credited_ranges,zero_credit_reason)
    select p_branch,p_month,next_version,c.row_id,c.employee_id,c.work_date,c.scheduled_minutes,c.supplemental_minutes,
      c.adjusted_minutes,c.overtime,c.regular_minutes+c.overtime,c.start_at,c.end_at,
      coalesce((select range_agg(tstzrange(i.start_at,i.end_at,'[)')) from inputs i
        where (i.row_id=c.row_id or i.schedule_id=c.row_id) and i.start_at<i.end_at), '{}'::tstzmultirange),
      c.zero_credit_reason
    from credits c cross join history returning row_id
  )
  select jsonb_build_object('employees',count(distinct c.employee_id),'credited',h.credited_minutes,
    'scheduled',coalesce(sum(c.scheduled_minutes),0),'supplemental',coalesce(sum(c.supplemental_minutes),0),
    'overtime',coalesce(sum(c.overtime),0)) into totals
  from history h left join credits c on true group by h.credited_minutes;
  if totals is distinct from p_expected_totals then
    raise exception 'Giờ công đã thay đổi. Hãy tải lại và kiểm tra số liệu trước khi chốt.' using errcode='40001';
  end if;
  return next_version;
end;
$$;

revoke all on function private.timesheet_write_lock(),private.timesheet_assert_open(uuid,date),
  private.timesheet_assert_schedule_open(uuid),private.timesheet_guard_write(),
  private.timesheet_zero_state(public.work_schedules,public.attendance_sessions),private.timesheet_inputs(date,date,uuid),
  private.timesheet_issues(uuid,date),public.timesheet_review(uuid,date),public.timesheet_confirm_zero(uuid,text),
  public.timesheet_set_closed(uuid,date,boolean,integer,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.timesheet_review(uuid,date),public.timesheet_confirm_zero(uuid,text),
  public.timesheet_set_closed(uuid,date,boolean,integer,text,jsonb) to authenticated;

commit;
