begin;

-- NULL offset with a positive duration is the original duration-only rule.
alter table public.shifts
  add column break_offset integer,
  add column break_paid boolean not null default false,
  add constraint shifts_pause_bounds check (
    (break_offset is null and not break_paid) or
    (break_offset is not null and break_offset >= 0 and break_minutes > 0
      and break_offset <= public.phase3_shift_duration_minutes(start_time,end_time) - break_minutes)
  );
alter table public.work_schedules
  add column break_offset_snapshot integer,
  add column break_paid_snapshot boolean not null default false,
  add constraint schedule_pause_bounds check (
    (break_offset_snapshot is null and not break_paid_snapshot) or
    (break_offset_snapshot is not null and break_offset_snapshot >= 0 and break_minutes_snapshot > 0
      and make_interval(mins => break_offset_snapshot + break_minutes_snapshot) <= scheduled_end_at - scheduled_start_at
      and make_interval(mins => break_minutes_snapshot) < scheduled_end_at - scheduled_start_at)
  );

-- Reuse the authorized template and department transaction.
create function public.phase3_shift_save_with_break(
  p_branch uuid, p_shift uuid, p_code text, p_name text, p_start time, p_end time,
  p_break integer, p_departments uuid[], p_offset integer, p_paid boolean
) returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare
  saved uuid;
  target uuid;
  prior public.shifts%rowtype;
begin
  if p_shift is not null then
    select branch_id into target from public.shifts where id=p_shift;
    if target is null or not public.phase3_can_manage_branch(target) then
      raise exception 'Shift management permission required' using errcode='42501';
    end if;
    perform public.phase3_lock_mutation(array[]::uuid[],array[target]);
    select * into strict prior from public.shifts where id=p_shift for update;
    if prior.break_offset is not null then
      update public.shifts set break_offset=null, break_paid=false where id=p_shift;
    end if;
  end if;
  if p_offset is null and p_break > 0 and
     (p_shift is null or prior.break_offset is not null or prior.break_minutes <> p_break) then
    raise exception 'Missing break window' using errcode='22023';
  end if;
  saved := public.phase3_shift_save_with_departments(p_branch,p_shift,p_code,p_name,p_start,p_end,p_break,p_departments);
  update public.shifts set break_offset=p_offset, break_paid=p_paid where id=saved;
  return saved;
end;
$$;
revoke all on function public.phase3_shift_save_with_break(uuid,uuid,text,text,time,time,integer,uuid[],integer,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.phase3_shift_save_with_break(uuid,uuid,text,text,time,time,integer,uuid[],integer,boolean)
  to authenticated;

create function private.snapshot_shift_break() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
  if tg_op='UPDATE' and (new.shift_id,new.branch_id,new.work_date) is not distinct from
    (old.shift_id,old.branch_id,old.work_date) then
    new.break_offset_snapshot := old.break_offset_snapshot;
    new.break_paid_snapshot := old.break_paid_snapshot;
  elsif tg_op='INSERT' and new.assignment_request_id is not null then
    -- Replacement and exchange copy the original, even if the template changed.
    select w.break_offset_snapshot,w.break_paid_snapshot
      into strict new.break_offset_snapshot,new.break_paid_snapshot
      from public.employee_requests r join public.work_schedules w
        on w.id=case when new.employee_id=r.counterpart_id then r.schedule_id else r.counterpart_schedule_id end
      where r.id=new.assignment_request_id and w.shift_id=new.shift_id and w.work_date=new.work_date;
  else
    select s.break_offset,s.break_paid into strict new.break_offset_snapshot,new.break_paid_snapshot
      from public.shifts s where s.id=new.shift_id and s.branch_id=new.branch_id for share;
  end if;
  return new;
end;
$$;
revoke all on function private.snapshot_shift_break() from public,anon,authenticated,service_role;
create trigger snapshot_shift_break before insert or update on public.work_schedules
  for each row execute function private.snapshot_shift_break();

-- Subtract from regular work only. Multirange subtraction also handles overlapping leave.
create or replace function public.attendance_credit_parts(p_id uuid, p_in timestamptz, p_out timestamptz,
  p_approved boolean, p_except uuid default null)
returns table(inside integer, outside integer, overtime integer, work_ranges tstzmultirange, ot_ranges tstzmultirange)
language sql stable security invoker set search_path=pg_catalog as $$
  with bounds as (
    select tstzmultirange(tstzrange(w.scheduled_start_at,w.scheduled_end_at,'[)')) as planned,
      case when p_out>p_in then tstzmultirange(tstzrange(p_in,p_out,'[)')) else '{}'::tstzmultirange end as actual,
      case when w.break_offset_snapshot is null then w.break_minutes_snapshot else 0 end as rest,
      case when w.break_offset_snapshot is not null and not w.break_paid_snapshot then
        tstzmultirange(tstzrange(
          w.scheduled_start_at + make_interval(mins => w.break_offset_snapshot),
          w.scheduled_start_at + make_interval(mins => w.break_offset_snapshot + w.break_minutes_snapshot), '[)'))
        else '{}'::tstzmultirange end as pause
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
    select planned,rest,(case when p_approved then actual else actual * planned end)-absent-ot-pause as work,
      ot-absent as extra from bounds cross join exclusions
  ), mins as (
    select greatest(0,(select floor(sum(extract(epoch from upper(r)-lower(r)))/60)::int from unnest(work * planned) r)-rest) as base,
      greatest(0,(select floor(sum(extract(epoch from upper(r)-lower(r)))/60)::int from unnest(work) r)-rest) as total,
      coalesce((select floor(sum(extract(epoch from upper(r)-lower(r)))/60)::int from unnest(extra) r),0) as ot,
      work,extra from segments
  )
  select base,total-base,ot,work,extra from mins;
$$;

-- Planned minutes in the monthly snapshot use the same paid flag.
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
    greatest(0,floor(extract(epoch from w.scheduled_end_at-w.scheduled_start_at)/60)::integer - case when w.break_paid_snapshot then 0 else w.break_minutes_snapshot end),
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

commit;
