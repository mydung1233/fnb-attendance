begin;

-- Same minute sources and OT grouping as timesheet_set_closed_checked.
create or replace function private.pay_rows(p_branch uuid,p_month date,p_version integer,p_factor numeric,p_employee uuid)
returns jsonb language sql stable set search_path=pg_catalog as $$
  with inputs as materialized (
    select * from private.timesheet_inputs(p_month,(p_month+interval '1 month')::date,p_branch)
    where p_version is null and (p_employee is null or employee_id=p_employee)
  ), conflicts as materialized (
    select record_id from private.timesheet_issues(p_branch,p_month)
    where p_version is null and kind='OVERLAP'
  ), overtime as (
    select schedule_id,sum(overtime_seconds) as seconds from inputs
    where source='OVERTIME' group by schedule_id
  ), credits as (
    select employee_id,row_id,work_date,credited_minutes-overtime_minutes as regular,
      overtime_minutes as ot,zero_credit_reason,null::integer as running
    from public.timesheet_snapshot_rows
    where branch_id=p_branch and month=p_month and version=p_version
      and (p_employee is null or employee_id=p_employee)
    union all
    select i.employee_id,i.row_id,i.work_date,i.regular_minutes,
      floor((i.overtime_seconds+coalesce(o.seconds,0))/60)::integer,i.zero_credit_reason,null
    from inputs i left join overtime o on o.schedule_id=i.row_id
    where i.source<>'OVERTIME' and i.session_state is distinct from 'OPEN'
      and ((i.start_at is not null and i.end_at is not null) or i.zero_credit_reason is not null)
      and not exists(select from conflicts c where c.record_id=i.row_id)
    union all
    select i.employee_id,i.row_id,i.work_date,0,0,null,m.inside+m.outside
    from inputs i join public.attendance_sessions a on a.schedule_id=i.row_id
    cross join lateral public.attendance_credit_parts(i.row_id,a.checked_in_at,now(),false) m
    where i.session_state='OPEN' and not i.leave_approved and a.checked_in_at is not null
  ), source as (
    select t.*,coalesce(w.shift_name_snapshot,'Công bổ sung') ||
        case when t.zero_credit_reason is not null and exists(select from private.timesheet_zero_credit z
          where z.schedule_id=t.row_id and z.absent) then ' · Vắng không phép' else '' end as shift_name
    from credits t left join public.work_schedules w on w.id=t.row_id
  ), additions as (
    select employee_id,
      coalesce(sum(amount) filter(where category='BONUS'),0) as bonus,
      coalesce(sum(amount) filter(where category='ALLOWANCE'),0) as allowance,
      jsonb_agg(jsonb_build_object('id',id,'revision',revision,'category',category,'kind',kind,
        'amount',amount,'note',note) order by id) as items
    from private.pay_additions_current
    where branch_id=p_branch and month=p_month and not cancelled and (p_employee is null or employee_id=p_employee)
    group by employee_id
  ), people as (
    -- Keep existing grants visible even after an employee leaves the branch.
    select employee_id from additions
    union
    select employee_id from source
    union
    select a.user_id from public.branch_assignments a join public.employees e on e.user_id=a.user_id
    join public.profiles p on p.id=e.user_id
    where (p_employee is null or a.user_id=p_employee) and a.branch_id=p_branch and p.role in ('EMPLOYEE','MANAGER') and e.is_active
      and a.ended_at is null and greatest(a.assigned_at,e.start_date)<p_month+interval '1 month'
  ), priced as (
    select u.employee_id,s.row_id,s.work_date,s.shift_name,s.running,coalesce(s.regular,0) as regular,coalesce(s.ot,0) as ot,
      r.effective,r.hourly,coalesce(s.regular,0)::numeric*coalesce(r.hourly,0) as base,
      coalesce(s.ot,0)::numeric*coalesce(r.hourly,0)*p_factor as extra
    from people u left join source s using(employee_id)
    left join lateral (
      select h.effective,h.hourly from private.pay_rates h where h.employee_id=u.employee_id
        and h.effective<=coalesce(s.work_date,(p_month+interval '1 month')::date-1)
      order by h.effective desc,h.id desc limit 1
    ) r on true
  ), totals as (
    -- Keep the month-end rate available without manufacturing a shift.
    select employee_id,max(hourly) filter(where row_id is null) as fallback_hourly,
      sum(regular) as regular,sum(ot) as ot,count(*) filter(where regular+ot>0) as shifts,
      bool_or((hourly is null and (regular>0 or ot>0)) or regular<0 or ot<0) as missing,
      round(sum(base)/60) as normal_pay,round(sum(base+extra)/60) as total,
      jsonb_agg(jsonb_build_object('shift',shift_name,'minutes',running,'hourly',hourly,
        'amount',round(running::numeric*hourly/60)) order by row_id) filter(where running is not null) as active,
      jsonb_agg(jsonb_build_object('date',work_date,'shift',shift_name,'id',row_id,
        'regular',regular,'ot',ot,'effective',effective,'hourly',hourly,
        'amount',case when hourly is not null or regular+ot=0 then round((base+extra)/60,2) end) order by work_date,row_id) filter(where running is null and row_id is not null) as lines
    from priced group by employee_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('employee',t.employee_id,'name',coalesce(p.full_name,e.employee_code),
    'code',e.employee_code,'branch',b.name,'regular',t.regular,'ot',t.ot,'shifts',t.shifts,
    'missing',t.missing,'fallbackHourly',t.fallback_hourly,'department',d.name,'active',coalesce(t.active,'[]'::jsonb),'lines',coalesce(t.lines,'[]'::jsonb),'factor',p_factor,
    'normalPay',case when not t.missing then t.normal_pay end,
    'otPay',case when not t.missing then t.total-t.normal_pay end,
    'additions',coalesce(a.items,'[]'::jsonb),'bonus',coalesce(a.bonus,0),'allowance',coalesce(a.allowance,0),
    'total',case when not t.missing then t.total+coalesce(a.bonus,0)+coalesce(a.allowance,0) end) order by t.employee_id),'[]'::jsonb)
  from totals t left join additions a on a.employee_id=t.employee_id join public.profiles p on p.id=t.employee_id
  left join public.employees e on e.user_id=t.employee_id left join public.departments d on d.id=e.department_id join public.branches b on b.id=p_branch;
$$;


revoke all on function private.pay_rows(uuid,date,integer,numeric,uuid) from public,anon,authenticated;

create or replace function private.pay_preview(p_branch uuid,p_month date,p_version integer,p_factor numeric)
returns jsonb language sql stable set search_path=pg_catalog as $$
  select private.pay_rows(p_branch,p_month,p_version,p_factor,null);
$$;

create or replace function public.payroll_read(p_branch uuid,p_month date) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare
  run private.pay_runs%rowtype;
  ver integer;
  multiplier numeric;
  items jsonb;
  state text;
  previous uuid;
begin
  if p_branch is null or public.phase3_can_manage_branch(p_branch) is not true then
    raise exception 'Không có quyền xem bảng lương chi nhánh.' using errcode='42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month)<>1 then
    raise exception 'Kỳ lương không hợp lệ.' using errcode='22023';
  end if;
  select * into run from private.pay_runs where branch_id=p_branch and month=p_month and reopened_at is null;
  if found then
    state := case when run.paid_at is null then 'CLOSED' else 'PAID' end;
    items := run.slips;
    multiplier := run.factor;
    ver := run.sheet_version;
  else
    select version into ver from public.timesheet_periods where branch_id=p_branch and month=p_month and closed;
    select factor into multiplier from private.pay_factors order by id desc limit 1;
    select id into previous from private.pay_runs where branch_id=p_branch and month=p_month order by closed_at desc limit 1;
    items := private.pay_preview(p_branch,p_month,ver,multiplier);
    state := case when items='[]'::jsonb or items @> '[{"missing":true}]'::jsonb then 'INCOMPLETE' else 'DRAFT' end;
  end if;
  return jsonb_build_object('month',p_month,'branch',p_branch,'version',ver,'factor',multiplier,
    'status',state,'rows',items,'closedAt',run.closed_at,'paidAt',run.paid_at,
    'token',coalesce(run.id::text,md5(jsonb_build_array(p_branch,p_month,previous,ver,multiplier,
      (select jsonb_agg(x-'active' order by x->>'employee') from jsonb_array_elements(items) x))::text)));
end $$;


create or replace function public.payroll_mine(p_month date) returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
  with me as (
    select auth.uid() as id,(p_month+interval '1 month')::date as until_date
    where extract(day from p_month)=1
  ), branches as (
    select branch_id from public.branch_assignments,me where user_id=me.id and ended_at is null
    union select branch_id from public.work_schedules,me where employee_id=me.id and work_date>=p_month and work_date<until_date
    union select branch_id from public.employee_requests,me where employee_id=me.id and work_date>=p_month and work_date<until_date
    union select branch_id from public.attendance_corrections,me where employee_id=me.id and work_date>=p_month and work_date<until_date
    union select branch_id from private.pay_additions_current,me where employee_id=me.id and month=p_month
    union select branch_id from public.timesheet_snapshot_rows,me where employee_id=me.id and month=p_month
    union select branch_id from private.pay_runs,me where month=p_month and reopened_at is null
      and slips @> jsonb_build_array(jsonb_build_object('employee',me.id))
  )
  select coalesce(jsonb_agg(item || jsonb_build_object('status',case
    when r.paid_at is not null then 'PAID' when r.id is not null then 'CLOSED'
    when (item->>'missing')::boolean then 'INCOMPLETE' else 'DRAFT' end,
    'branchId',b.branch_id,'version',coalesce(r.sheet_version,t.version),'paidAt',r.paid_at)
    order by b.branch_id),'[]'::jsonb)
  from branches b cross join me
  left join private.pay_runs r on r.branch_id=b.branch_id and r.month=p_month and r.reopened_at is null
  left join public.timesheet_periods t on t.branch_id=b.branch_id and t.month=p_month and t.closed
  cross join lateral jsonb_array_elements(coalesce(r.slips,private.pay_rows(b.branch_id,p_month,t.version,
    (select factor from private.pay_factors order by id desc limit 1),me.id))) item
  where item->>'employee'=me.id::text;
$$;

create or replace function public.payroll_change(p_branch uuid,p_month date,p_action text,p_token text,p_reason text)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare report jsonb; actor uuid:=auth.uid();
begin
  if not public.phase3_is_admin() then raise exception 'Chỉ Admin được xử lý bảng lương.' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(84373,6);
  perform 1 from public.profiles where id=actor and role='ADMIN' for share;
  if not found then raise exception 'Quyền quản trị đã thay đổi.' using errcode='42501'; end if;
  report := public.payroll_read(p_branch,p_month);
  if p_token is distinct from (report->>'token') then
    raise exception 'Dữ liệu đã thay đổi. Hãy tải lại bảng lương.' using errcode='40001';
  end if;
  if p_action='CLOSE' and report->>'version' is not null and report->>'status'='DRAFT' then
    insert into private.pay_runs(branch_id,month,sheet_version,factor,slips,closed_by)
    values(p_branch,p_month,(report->>'version')::integer,(report->>'factor')::numeric,report->'rows',actor);
  elsif p_action='REOPEN' and report->>'status'='CLOSED' then
    if coalesce(length(btrim(p_reason)),0) not between 1 and 500 or p_reason !~ '[^[:space:]]' then
      raise exception 'Nhập lý do mở lại từ 1 đến 500 ký tự.' using errcode='22023';
    end if;
    update private.pay_runs set reopened_by=actor,reopened_at=clock_timestamp(),reason=btrim(p_reason)
      where id=p_token::uuid and paid_at is null and reopened_at is null;
  elsif p_action='PAY' and report->>'status'='CLOSED' then
    update private.pay_runs set paid_by=actor,paid_at=clock_timestamp()
      where id=p_token::uuid and paid_at is null and reopened_at is null;
  else
    raise exception 'Kỳ lương thiếu dữ liệu hoặc trạng thái không cho phép thao tác.' using errcode='22023';
  end if;
  if p_action in ('CLOSE','PAY') then
    insert into public.payroll_notifications(employee_id,month,branch_name,paid)
      select (item->>'employee')::uuid,p_month,item->>'branch',p_action='PAY'
      from jsonb_array_elements(report->'rows') item;
  end if;
end $$;

commit;
