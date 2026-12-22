begin;

-- Caller privileges only. Intervals are half-open and never replace evidence.
create function public.attendance_credit_parts(p_id uuid, p_in timestamptz, p_out timestamptz,
  p_approved boolean, p_except uuid default null)
returns table(inside integer, outside integer, overtime integer, work_ranges tstzmultirange, ot_ranges tstzmultirange)
language sql stable security invoker set search_path=pg_catalog as $$
  with bounds as (
    select tstzmultirange(tstzrange(w.scheduled_start_at,w.scheduled_end_at,'[)')) as planned,
      case when p_out>p_in then tstzmultirange(tstzrange(p_in,p_out,'[)')) else '{}'::tstzmultirange end as actual,
      w.break_minutes_snapshot as rest
    from public.work_schedules w where w.id=p_id
  ), exclusions as (
    select coalesce(range_agg(span) filter(where away),'{}') as absent,
      coalesce(range_agg(span) filter(where not away),'{}') as ot
    from (
      select tstzrange(r.proposed_in,r.proposed_out,'[)') as span, r.kind='TEMPORARY_LEAVE' as away
      from public.employee_requests r where r.schedule_id=p_id and r.status='APPROVED'
        and r.proposed_out>r.proposed_in and (r.kind='TEMPORARY_LEAVE' or (r.kind='ADJUSTMENT' and r.supplemental_type='OVERTIME'))
      union all
      select tstzrange(c.proposed_in,c.proposed_out,'[)'),false from public.attendance_corrections c
      where c.schedule_id=p_id and c.status='EFFECTIVE' and c.correction_type='OVERTIME' and c.id is distinct from p_except
    ) e
  ), segments as (
    select planned,rest,(case when p_approved then actual else actual * planned end)-absent-ot as work,
      ot-absent as extra from bounds cross join exclusions
  ), mins as (
    select greatest(0,(select floor(sum(extract(epoch from upper(r)-lower(r)))/60)::int from unnest(work * planned) r)-rest) as base,
      greatest(0,(select floor(sum(extract(epoch from upper(r)-lower(r)))/60)::int from unnest(work) r)-rest) as total,
      coalesce((select floor(sum(extract(epoch from upper(r)-lower(r)))/60)::int from unnest(extra) r),0) as ot,
      work,extra from segments
  )
  select base,total-base,ot,work,extra from mins;
$$;
revoke all on function public.attendance_credit_parts(uuid,timestamptz,timestamptz,boolean,uuid) from public,anon;
grant execute on function public.attendance_credit_parts(uuid,timestamptz,timestamptz,boolean,uuid) to authenticated;

-- Same priority as correction_regular. Only rows visible through the caller's RLS policies.
create function public.timesheet_live_credit(p_ids uuid[])
returns table(schedule_id uuid, effective_in timestamptz, effective_out timestamptz,
  regular_minutes integer, outside_minutes integer, overtime_minutes integer)
language sql stable security invoker set search_path=pg_catalog as $$
  select w.id,x.i,x.o,m.inside,m.outside,m.overtime
  from public.work_schedules w
  left join lateral (
    select * from (
      select c.proposed_in i,c.proposed_out o,1 priority,c.created_at at_time,c.id
      from public.attendance_corrections c where c.schedule_id=w.id and c.status='EFFECTIVE' and c.correction_type<>'OVERTIME'
      union all
      select r.proposed_in,r.proposed_out,2,r.decided_at,r.id from public.employee_requests r
      where r.schedule_id=w.id and r.kind='ADJUSTMENT' and r.status='APPROVED' and r.supplemental_type is distinct from 'OVERTIME'
      union all
      select a.checked_in_at,a.checked_out_at,3,a.checked_in_at,a.schedule_id from public.attendance_sessions a where a.schedule_id=w.id
    ) d order by priority,at_time desc,id desc limit 1
  ) x on true
  cross join lateral public.attendance_credit_parts(w.id,x.i,x.o,x.priority<3) m
  where w.id=any(p_ids) and w.status='SCHEDULED'
    and not exists(select from public.employee_requests r where r.schedule_id=w.id and r.kind='LEAVE' and r.status='APPROVED');
$$;
revoke all on function public.timesheet_live_credit(uuid[]) from public,anon;
grant execute on function public.timesheet_live_credit(uuid[]) to authenticated;

-- Correction audit totals. A proposed replacement can differ from the original session.
create or replace function private.correction_total(p_schedule uuid,p_in timestamptz,p_out timestamptz,p_except uuid default null)
returns integer language sql stable set search_path=pg_catalog as $$
  select case when p_schedule is null then private.correction_credit_minutes(null,p_in,p_out,false)
    else (select m.inside+m.outside+m.overtime from public.attendance_credit_parts(p_schedule,p_in,p_out,
      not exists(select from public.attendance_sessions a where a.schedule_id=p_schedule and a.checked_in_at=p_in and a.checked_out_at=p_out)
      or exists(select from public.employee_requests r where r.schedule_id=p_schedule and r.kind='ADJUSTMENT'
        and r.status='APPROVED' and r.supplemental_type is distinct from 'OVERTIME' and r.proposed_in=p_in and r.proposed_out=p_out)
      or exists(select from public.attendance_corrections c where c.schedule_id=p_schedule and c.id is distinct from p_except
        and c.correction_type<>'OVERTIME' and (c.status='EFFECTIVE' or (p_except is not null and c.status='SUPERSEDED'))
        and c.proposed_in=p_in and c.proposed_out=p_out),p_except) m) end;
$$;
create or replace function private.timesheet_inputs(p_start date,p_end date,p_branch uuid default null)
returns table(row_id uuid, employee_id uuid, branch_id uuid, work_date date, schedule_id uuid,
  source text, leave_approved boolean, session_state text, start_at timestamptz,end_at timestamptz,
  scheduled_minutes integer, supplemental_minutes integer, adjusted_minutes integer, overtime_seconds numeric,
  regular_minutes integer, zero_credit_reason text)
language sql stable set search_path=pg_catalog as $$
  with scheduled as (
    select w.*,case when a.state='OPEN' and now()>a.checkout_deadline_at then 'MISSING_CHECKOUT' else a.state end as session_state, x.start_at,x.end_at,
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
    case when (w.supplemental or w.correction_type is not null) and w.correction_type is distinct from 'CORRECTION' then m.minutes else m.beyond end,
    case when w.correction_type='CORRECTION' then m.minutes-m.beyond else 0 end,
    0::numeric,m.minutes,case when w.start_at is null or w.end_at is null then w.zero_reason end
  from scheduled w cross join lateral (
    select case when w.leave_approved then 0 else p.inside+p.outside end as minutes,
      case when w.leave_approved then 0 else p.outside end as beyond
    from public.attendance_credit_parts(w.id,w.start_at,w.end_at,w.supplemental or w.correction_type is not null) p
  ) m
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

create function private.timesheet_ranges(p_schedule uuid,p_source text,p_start timestamptz,p_end timestamptz)
returns tstzmultirange language sql stable set search_path=pg_catalog as $$
  select case when p_start is null or p_end is null or p_end<=p_start then '{}'::tstzmultirange
    when p_source='UNASSIGNED' then tstzmultirange(tstzrange(p_start,p_end,'[)'))
    else (select case when p_source='OVERTIME' then m.ot_ranges * tstzmultirange(tstzrange(p_start,p_end,'[)'))
      else m.work_ranges end
      from public.attendance_credit_parts(p_schedule,p_start,p_end,
        exists(select from public.employee_requests r where r.schedule_id=p_schedule and r.kind='ADJUSTMENT'
          and r.status='APPROVED' and r.supplemental_type is distinct from 'OVERTIME')
        or exists(select from public.attendance_corrections c where c.schedule_id=p_schedule and c.status='EFFECTIVE'
          and c.correction_type<>'OVERTIME')) m) end;
$$;
revoke all on function private.timesheet_ranges(uuid,text,timestamptz,timestamptz) from public,anon,authenticated,service_role;

create or replace function private.timesheet_issues(p_branch uuid,p_month date)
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
      and n.start_at<t.end_at and ((n.end_at>t.start_at and
        private.timesheet_ranges(t.schedule_id,t.source,t.start_at,t.end_at) &&
        private.timesheet_ranges(n.schedule_id,n.source,n.start_at,n.end_at)) or (n.session_state='OPEN' and exists (
        select from public.attendance_sessions a where a.schedule_id=n.schedule_id and a.checkout_deadline_at>t.start_at)));
$$;

create or replace function public.timesheet_set_closed(p_branch uuid,p_month date,p_close boolean,p_expected_version integer,p_note text,p_expected_totals jsonb)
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

commit;
