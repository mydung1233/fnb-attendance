begin;

-- Existing zero decisions are not evidence of an unexcused absence.
alter table private.timesheet_zero_credit add column absent boolean not null default false;
alter table public.timesheet_closing_history add column early boolean not null default false;
create table private.timesheet_zero_history (
  id bigint generated always as identity primary key,
  schedule_id uuid not null,
  actor_id uuid not null,
  occurred_at timestamptz not null default clock_timestamp(),
  action text not null check(action in ('CONFIRM','CANCEL','SUPERSEDE')),
  decision jsonb not null
);
create index zero_history_schedule on private.timesheet_zero_history(schedule_id,id desc);
alter table private.timesheet_zero_history enable row level security;
revoke all on private.timesheet_zero_history from public,anon,authenticated,service_role;

create function private.audit_zero_decision() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
  if tg_op<>'INSERT' then
    insert into private.timesheet_zero_history(schedule_id,actor_id,action,decision)
      values(old.schedule_id,coalesce(auth.uid(),old.actor_id),
        case when tg_op='DELETE' and pg_trigger_depth()=1 then 'CANCEL' else 'SUPERSEDE' end,to_jsonb(old));
  end if;
  if tg_op<>'DELETE' then
    insert into private.timesheet_zero_history(schedule_id,actor_id,action,decision)
      values(new.schedule_id,new.actor_id,'CONFIRM',to_jsonb(new));
  end if;
  return null;
end $$;
create trigger zero_audit after insert or update or delete on private.timesheet_zero_credit
  for each row execute function private.audit_zero_decision();

-- Approved replacement evidence invalidates a prior zero, even if revoked later.
create function private.retire_absence() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
  delete from private.timesheet_zero_credit where schedule_id=new.schedule_id and absent;
  return null;
end $$;
create trigger retire_absence_request after insert or update on public.employee_requests
  for each row when (new.status='APPROVED') execute function private.retire_absence();
create trigger retire_absence_correction after insert or update on public.attendance_corrections
  for each row when (new.status='EFFECTIVE') execute function private.retire_absence();
create trigger retire_absence_session after insert on public.attendance_sessions
  for each row execute function private.retire_absence();

create function public.timesheet_zero_status(p_ids uuid[])
returns table(schedule_id uuid,resolved boolean,absent boolean,eligible boolean,can_cancel boolean,
  token text,reason text,confirmed_at timestamptz,actor text)
language sql stable security definer set search_path=pg_catalog as $$
  with scope as materialized (
    select w.id,w.status,w.scheduled_end_at,w.updated_at,w.employee_id,w.branch_id,w.work_date,
      private.timesheet_zero_state(w,a) as evidence,a.schedule_id is null as empty_session,
      coalesce(p.closed,false) as locked,p.version,
      public.phase3_can_manage_branch(w.branch_id) and auth.uid()<>w.employee_id as manage
    from public.work_schedules w left join public.attendance_sessions a on a.schedule_id=w.id
    left join public.timesheet_periods p on p.branch_id=w.branch_id and p.month=date_trunc('month',w.work_date::timestamp)::date
    where w.id=any(p_ids) and (w.employee_id=auth.uid() or public.phase3_can_manage_branch(w.branch_id))
  )
  select s.id,z.schedule_id is not null,coalesce(z.absent,false),
    s.manage and not s.locked and s.status='SCHEDULED' and s.scheduled_end_at<=clock_timestamp()
    and s.empty_session and z.schedule_id is null
    and not exists(select from public.attendance_corrections c where c.schedule_id=s.id and c.status='EFFECTIVE')
    and not exists(select from public.employee_requests r where
      (r.schedule_id=s.id and r.status='APPROVED' and r.kind in ('LEAVE','ADJUSTMENT'))
      or (r.status='PENDING' and (r.schedule_id=s.id or r.counterpart_schedule_id=s.id
        or (r.schedule_id is null and r.employee_id=s.employee_id and r.branch_id=s.branch_id
          and (r.work_date=s.work_date or r.schedule_candidates @> jsonb_build_array(jsonb_build_object('id',s.id))))))),
    s.manage and not s.locked and coalesce(z.absent,false),
    case when s.manage then md5(jsonb_build_array(s.id,s.updated_at,s.evidence,s.version,
      (select max(h.id) from private.timesheet_zero_history h where h.schedule_id=s.id))::text) end,
    case when s.manage then z.reason end,z.confirmed_at,case when s.manage then coalesce(u.full_name,z.actor_id::text) end
  from scope s left join private.timesheet_zero_credit z on z.schedule_id=s.id and z.source_state=s.evidence
  left join public.profiles u on u.id=z.actor_id;
$$;

create function public.timesheet_absence_set(p_items jsonb,p_cancel boolean,p_reason text)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare ids uuid[]; matched integer;
begin
  if p_cancel is null or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)=0
    or (not p_cancel and (coalesce(length(btrim(p_reason)),0) not between 1 and 500 or p_reason !~ '[^[:space:]]')) then
    raise exception 'Chọn ca và nhập lý do xác nhận vắng.' using errcode='22023';
  end if;
  select array_agg(distinct x.id) into ids from jsonb_to_recordset(p_items) x(id uuid,token text);
  if cardinality(ids)<>jsonb_array_length(p_items) then raise exception 'Ca bị trùng.' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(84373,6);
  if exists(select from unnest(ids) i left join public.work_schedules w on w.id=i
    where w.id is null or w.employee_id=auth.uid() or public.phase3_can_manage_branch(w.branch_id) is not true) then
    raise exception 'Không có quyền xử lý ca này.' using errcode='42501';
  end if;
  select count(*) into matched from public.timesheet_zero_status(ids) s
    join jsonb_to_recordset(p_items) x(id uuid,token text) on x.id=s.schedule_id and x.token=s.token
    where case when p_cancel then s.can_cancel else s.eligible end;
  if matched<>cardinality(ids) then
    raise exception 'Ca đã thay đổi, đã khóa hoặc không đủ điều kiện. Hãy tải lại danh sách.' using errcode='40001';
  end if;
  if p_cancel then
    delete from private.timesheet_zero_credit where schedule_id=any(ids) and absent;
  else
    insert into private.timesheet_zero_credit(schedule_id,source_state,actor_id,reason,absent)
      select w.id,private.timesheet_zero_state(w,null::public.attendance_sessions),auth.uid(),btrim(p_reason),true
      from public.work_schedules w where w.id=any(ids)
      on conflict(schedule_id) do update set source_state=excluded.source_state,actor_id=excluded.actor_id,
        confirmed_at=clock_timestamp(),reason=excluded.reason,absent=true;
  end if;
end $$;

-- Additional guard for schedule edits such as notes that the original credit guard skips.
create function private.guard_closed_schedule_edit() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
  perform private.timesheet_write_lock();
  perform private.timesheet_assert_open(old.branch_id,old.work_date);
  return new;
end $$;
create trigger guard_closed_schedule_edit before update on public.work_schedules
  for each row execute function private.guard_closed_schedule_edit();

create or replace function public.timesheet_confirm_zero(p_schedule uuid,p_reason text)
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
  -- Materialize the same deadline transition as attendance_close_overdue_locked, scoped to this shift.
  with expired as (
    update public.attendance_sessions set state='MISSING_CHECKOUT',closed_at=now(),closure_reason='DEADLINE_EXPIRED'
    where schedule_id=w.id and state='OPEN' and checkout_deadline_at<now() returning schedule_id
  )
  insert into private.attendance_session_audit(schedule_id,event_type,occurred_at)
    select schedule_id,'MISSING_CHECKOUT',now() from expired;
  select * into a from public.attendance_sessions where schedule_id=w.id;
  select * into x from private.timesheet_inputs(w.work_date,w.work_date+1,w.branch_id) t where t.row_id=w.id and t.source='SCHEDULE';
  -- Legacy admin clients may explicitly grant zero without asserting absence.
  if (a.schedule_id is null and not exists(select from public.timesheet_zero_status(array[w.id]) where eligible))
    or x.zero_credit_reason is not null or a.state='OPEN' or x.leave_approved or (x.start_at is not null and x.end_at is not null)
    or exists(select from public.employee_requests r where r.status='PENDING'
      and (r.schedule_id=w.id or r.counterpart_schedule_id=w.id or
        (r.schedule_id is null and r.employee_id=w.employee_id and r.branch_id=w.branch_id and r.work_date=w.work_date))) then
    raise exception 'Hãy xử lý ca mở hoặc yêu cầu đang chờ trước khi xác nhận.' using errcode='22023';
  end if;
  insert into private.timesheet_zero_credit(schedule_id,source_state,actor_id,reason)
  values(w.id,private.timesheet_zero_state(w,a),auth.uid(),btrim(p_reason))
  on conflict(schedule_id) do update set source_state=excluded.source_state,actor_id=excluded.actor_id,
    absent=false,reason=excluded.reason,confirmed_at=clock_timestamp();
end;
$$;
create or replace function private.timesheet_issues(p_branch uuid,p_month date)
returns table(kind text, record_id uuid, work_date date)
language sql stable set search_path=pg_catalog as $$
  with target as materialized (
    select * from private.timesheet_inputs(p_month,(p_month+interval '1 month')::date,p_branch)
  ), nearby as materialized (
    select * from private.timesheet_inputs(p_month-3,(p_month+interval '1 month')::date+3)
  )
  select 'OPEN',t.schedule_id,t.work_date from target t where t.source='SCHEDULE' and (t.session_state='OPEN'
    or (t.end_at is not null and exists(select from public.attendance_sessions a where a.schedule_id=t.schedule_id and a.state='OPEN')))
  union all
  select 'UNFINISHED',t.schedule_id,t.work_date from target t join public.work_schedules w on w.id=t.schedule_id
    where t.source='SCHEDULE' and not t.leave_approved and t.session_state is distinct from 'OPEN'
      and w.scheduled_end_at>now()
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
      and n.start_at<t.end_at and ((n.end_at>t.start_at and
        private.timesheet_ranges(t.schedule_id,t.source,t.start_at,t.end_at) &&
        private.timesheet_ranges(n.schedule_id,n.source,n.start_at,n.end_at)) or (n.session_state='OPEN' and exists (
        select from public.attendance_sessions a where a.schedule_id=n.schedule_id and a.checkout_deadline_at>t.start_at)));
$$;
create or replace function private.timesheet_set_closed_checked(p_branch uuid,p_month date,p_close boolean,p_expected_version integer,p_note text,p_expected_totals jsonb,p_early boolean)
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
  if p_early then
    if p_month<>date_trunc('month',clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date
      or coalesce(p_note,'') !~ '[^[:space:]]' then
      raise exception 'Chỉ chốt sớm tháng hiện tại và phải nhập lý do.' using errcode='22023';
    end if;
    if exists(select from public.attendance_sessions a join public.work_schedules w on w.id=a.schedule_id
      where w.branch_id=p_branch and w.work_date>=p_month and w.work_date<p_month+interval '1 month' and a.state='OPEN') then
      raise exception 'Còn phiên chấm công đang mở.' using errcode='22023';
    end if;
  elsif p_month+interval '1 month'>(clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date then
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
    insert into public.timesheet_closing_history(branch_id,month,version,action,actor_id,actor_name,note,early,credited_minutes)
    select p_branch,p_month,next_version,'CLOSE',auth.uid(),actor,nullif(btrim(p_note),''),p_early,
      coalesce(sum(c.regular_minutes+c.overtime),0)::integer from credits c returning credited_minutes
  ), snapshot as (
    insert into public.timesheet_snapshot_rows(branch_id,month,version,row_id,employee_id,work_date,scheduled_minutes,
      supplemental_minutes,adjusted_minutes,overtime_minutes,credited_minutes,effective_in,effective_out,credited_ranges,zero_credit_reason)
    select p_branch,p_month,next_version,c.row_id,c.employee_id,c.work_date,c.scheduled_minutes,c.supplemental_minutes,
      c.adjusted_minutes,c.overtime,c.regular_minutes+c.overtime,c.start_at,c.end_at,
      coalesce((select range_agg(private.timesheet_ranges(i.schedule_id,i.source,i.start_at,i.end_at)) from inputs i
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
create or replace function private.pay_preview(p_branch uuid,p_month date,p_version integer,p_factor numeric)
returns jsonb language sql stable set search_path=pg_catalog as $$
  with source as (
    select t.employee_id,t.row_id,t.work_date,t.credited_minutes-t.overtime_minutes as regular,
      t.overtime_minutes as ot,coalesce(w.shift_name_snapshot,'Công bổ sung') ||
        case when t.zero_credit_reason is not null and exists(select from private.timesheet_zero_credit z
          where z.schedule_id=t.row_id and z.absent) then ' · Vắng không phép' else '' end as shift_name
    from public.timesheet_snapshot_rows t left join public.work_schedules w on w.id=t.row_id
    where t.branch_id=p_branch and t.month=p_month and t.version=p_version
  ), people as (
    select employee_id from source
    union
    select a.user_id from public.branch_assignments a join public.employees e on e.user_id=a.user_id
    join public.profiles p on p.id=e.user_id
    where a.branch_id=p_branch and p.role in ('EMPLOYEE','MANAGER') and e.is_active
      and a.ended_at is null and greatest(a.assigned_at,e.start_date)<p_month+interval '1 month'
  ), priced as (
    select u.employee_id,s.row_id,s.work_date,s.shift_name,coalesce(s.regular,0) as regular,coalesce(s.ot,0) as ot,
      r.effective,r.hourly,coalesce(s.regular,0)::numeric*r.hourly as base,
      coalesce(s.ot,0)::numeric*r.hourly*p_factor as extra
    from people u left join source s using(employee_id)
    left join lateral (
      select h.effective,h.hourly from private.pay_rates h where h.employee_id=u.employee_id
        and h.effective<=coalesce(s.work_date,(p_month+interval '1 month')::date-1)
      order by h.effective desc,h.id desc limit 1
    ) r on true
  ), totals as (
    select employee_id,sum(regular) as regular,sum(ot) as ot,count(*) filter(where regular+ot>0) as shifts,
      bool_or(hourly is null or regular<0 or ot<0) as missing,
      round(sum(base)/60) as normal_pay,round(sum(base+extra)/60) as total,
      jsonb_agg(jsonb_build_object('date',work_date,'shift',shift_name,'id',row_id,
        'regular',regular,'ot',ot,'effective',effective,'hourly',hourly,
        'amount',round((base+extra)/60,2)) order by work_date,row_id) as lines
    from priced group by employee_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('employee',t.employee_id,'name',coalesce(p.full_name,e.employee_code),
    'code',e.employee_code,'branch',b.name,'regular',t.regular,'ot',t.ot,'shifts',t.shifts,
    'missing',t.missing,'lines',t.lines,'factor',p_factor,
    'normalPay',case when p_version is not null and not t.missing then t.normal_pay end,
    'otPay',case when p_version is not null and not t.missing then t.total-t.normal_pay end,
    'total',case when p_version is not null and not t.missing then t.total end) order by t.employee_id),'[]'::jsonb)
  from totals t join public.profiles p on p.id=t.employee_id
  left join public.employees e on e.user_id=t.employee_id join public.branches b on b.id=p_branch;
$$;

create or replace function public.timesheet_set_closed(p_branch uuid,p_month date,p_close boolean,p_expected_version integer,p_note text,p_expected_totals jsonb)
returns integer language sql security definer set search_path=pg_catalog as $$
  select private.timesheet_set_closed_checked($1,$2,$3,$4,$5,$6,false);
$$;
create function public.timesheet_close_early(p_branch uuid,p_month date,p_expected_version integer,p_note text,p_expected_totals jsonb)
returns integer language sql security definer set search_path=pg_catalog as $$
  select private.timesheet_set_closed_checked($1,$2,true,$3,$4,$5,true);
$$;
revoke all on function private.timesheet_set_closed_checked(uuid,date,boolean,integer,text,jsonb,boolean),
  private.audit_zero_decision(),private.retire_absence(),private.guard_closed_schedule_edit(),
  public.timesheet_zero_status(uuid[]),public.timesheet_absence_set(jsonb,boolean,text),
  public.timesheet_close_early(uuid,date,integer,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.timesheet_zero_status(uuid[]),public.timesheet_absence_set(jsonb,boolean,text),
  public.timesheet_close_early(uuid,date,integer,text,jsonb) to authenticated;
commit;
