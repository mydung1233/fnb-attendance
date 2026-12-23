begin;

-- Salary records are never joined into the employee directory.
create table private.pay_rates (
  id bigint generated always as identity primary key,
  employee_id uuid not null references public.employees(user_id),
  effective date not null check (isfinite(effective)),
  hourly integer not null check (hourly > 0),
  note text check (length(note)<=500),
  actor uuid not null references public.profiles(id),
  recorded_at timestamptz not null default clock_timestamp()
);
create index pay_rates_by_day on private.pay_rates(employee_id,effective desc,id desc);
create table private.pay_factors (
  id bigint generated always as identity primary key,
  factor numeric not null check (factor>0 and factor<=100 and factor=round(factor,4)),
  actor uuid references public.profiles(id),
  recorded_at timestamptz not null default clock_timestamp()
);
insert into private.pay_factors(factor) values(1);
create table private.pay_runs (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null,
  month date not null,
  sheet_version integer not null,
  sheet_action text not null default 'CLOSE' check(sheet_action='CLOSE'),
  factor numeric not null,
  slips jsonb not null check(jsonb_typeof(slips)='array'),
  closed_by uuid not null references public.profiles(id),
  closed_at timestamptz not null default clock_timestamp(),
  reopened_by uuid references public.profiles(id), reopened_at timestamptz, reason text,
  paid_by uuid references public.profiles(id), paid_at timestamptz,
  foreign key(branch_id,month,sheet_version,sheet_action)
    references public.timesheet_closing_history(branch_id,month,version,action),
  check (reopened_at is null or (paid_at is null and reopened_by is not null and coalesce(length(btrim(reason)),0) between 1 and 500)),
  check ((paid_at is null)=(paid_by is null))
);
create unique index payroll_one_active on private.pay_runs(branch_id,month) where reopened_at is null;
alter table private.pay_rates enable row level security;
alter table private.pay_factors enable row level security;
alter table private.pay_runs enable row level security;
revoke all on private.pay_rates,private.pay_factors,private.pay_runs from public,anon,authenticated,service_role;

create table public.payroll_notifications (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles(id),
  month date not null, branch_name text not null, paid boolean not null,
  created_at timestamptz not null default clock_timestamp()
);
alter table public.payroll_notifications enable row level security;
revoke all on public.payroll_notifications from public,anon,authenticated,service_role;
grant select on public.payroll_notifications to authenticated;
create policy payroll_notice_owner on public.payroll_notifications for select to authenticated
  using (employee_id=auth.uid());

create function public.pay_rate_history(p_employee uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if auth.uid() is null or (p_employee is distinct from auth.uid() and not public.phase3_is_admin()) then
    raise exception 'Không có quyền xem lương.' using errcode='42501';
  end if;
  return jsonb_build_object('today',today,'rates',coalesce((
    select jsonb_agg(jsonb_build_object('effective',effective,'hourly',hourly,'note',
      case when public.phase3_is_admin() then note end) order by effective desc,id desc)
    from private.pay_rates where employee_id=p_employee and (public.phase3_is_admin() or effective<=today)
  ),'[]'::jsonb));
end $$;

create function public.pay_rate_add(p_employee uuid,p_effective date,p_hourly integer,p_note text)
returns void language plpgsql security definer set search_path=pg_catalog as $$
begin
  if not public.phase3_is_admin() then raise exception 'Chỉ Admin được thiết lập lương.' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(84373,6);
  if not exists(select from public.employees e join public.profiles p on p.id=e.user_id
    where e.user_id=p_employee and p.role in ('EMPLOYEE','MANAGER')) or p_hourly is null or p_hourly<=0
    or p_effective is null or not isfinite(p_effective) or length(p_note)>500 then
    raise exception 'Kiểm tra nhân viên, ngày áp dụng và mức lương.' using errcode='22023';
  end if;
  insert into private.pay_rates(employee_id,effective,hourly,note,actor)
    values(p_employee,p_effective,p_hourly,nullif(btrim(p_note),''),auth.uid());
end $$;

create function public.pay_factor_add(p_factor numeric) returns void
language plpgsql security definer set search_path=pg_catalog as $$
begin
  if not public.phase3_is_admin() then raise exception 'Chỉ Admin được cấu hình OT.' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(84373,6);
  if p_factor is null or p_factor<=0 or p_factor>100 or round(p_factor,4)<>p_factor then
    raise exception 'Hệ số OT phải lớn hơn 0, tối đa 100 và tối đa 4 số thập phân.' using errcode='22023';
  end if;
  insert into private.pay_factors(factor,actor) values(p_factor,auth.uid());
end $$;

-- Amounts are integer VND-minute products and exact numeric OT products.
-- The final rounded total is authoritative. Allocate any rounding difference to OT.
create function private.pay_preview(p_branch uuid,p_month date,p_version integer,p_factor numeric)
returns jsonb language sql stable set search_path=pg_catalog as $$
  with source as (
    select t.employee_id,t.row_id,t.work_date,t.credited_minutes-t.overtime_minutes as regular,
      t.overtime_minutes as ot,coalesce(w.shift_name_snapshot,'Công bổ sung') as shift_name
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

create function public.payroll_read(p_branch uuid,p_month date) returns jsonb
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
    state := case when ver is null or items='[]'::jsonb or items @> '[{"missing":true}]'::jsonb then 'INCOMPLETE' else 'DRAFT' end;
  end if;
  return jsonb_build_object('month',p_month,'branch',p_branch,'version',ver,'factor',multiplier,
    'status',state,'rows',items,'closedAt',run.closed_at,'paidAt',run.paid_at,
    'token',coalesce(run.id::text,md5(jsonb_build_array(p_branch,p_month,previous,ver,multiplier,items)::text)));
end $$;

create function public.payroll_mine(p_month date) returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
  select coalesce(jsonb_agg(item || jsonb_build_object('status',case when r.paid_at is null then 'CLOSED' else 'PAID' end,
    'branchId',r.branch_id,'version',r.sheet_version,'paidAt',r.paid_at) order by r.branch_id),'[]'::jsonb)
  from private.pay_runs r cross join lateral jsonb_array_elements(r.slips) item
  where r.month=p_month and r.reopened_at is null and item->>'employee'=auth.uid()::text;
$$;

-- Same transaction lock and order as timesheet_set_closed. No client-supplied amounts.
create function public.payroll_change(p_branch uuid,p_month date,p_action text,p_token text,p_reason text)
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
  if p_action='CLOSE' and report->>'status'='DRAFT' then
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

create function private.guard_payroll_sheet() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
  if exists(select from private.pay_runs r where r.branch_id=old.branch_id and r.month=old.month and r.reopened_at is null) then
    raise exception 'Bảng lương đã chốt. Không thể mở khóa bảng công.' using errcode='55000';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
create trigger payroll_sheet_lock before update or delete on public.timesheet_periods
  for each row when (old.closed) execute function private.guard_payroll_sheet();

revoke all on function private.guard_payroll_sheet(),private.pay_preview(uuid,date,integer,numeric),
  public.pay_rate_history(uuid),public.pay_rate_add(uuid,date,integer,text),public.pay_factor_add(numeric),
  public.payroll_read(uuid,date),public.payroll_mine(date),public.payroll_change(uuid,date,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function public.pay_rate_history(uuid),public.pay_rate_add(uuid,date,integer,text),public.pay_factor_add(numeric),
  public.payroll_read(uuid,date),public.payroll_mine(date),public.payroll_change(uuid,date,text,text,text)
  to authenticated;
commit;
