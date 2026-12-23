begin;

-- Append-only history. A cancellation is a new revision, never a deletion.
create table private.pay_additions (
  id uuid not null default gen_random_uuid(),
  revision integer not null default 1 check(revision>0),
  branch_id uuid not null references public.branches(id),
  month date not null check(isfinite(month) and extract(day from month)=1),
  employee_id uuid not null references public.employees(user_id),
  category text not null,
  kind text not null,
  amount bigint not null check(amount between 1 and 9007199254740991),
  note text not null default '' check(length(note)<=500),
  cancelled boolean not null default false,
  actor uuid not null references public.profiles(id),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key(id,revision),
  check((category='BONUS' and kind in ('Thưởng chuyên cần','Thưởng hiệu suất','Thưởng ngày lễ','Thưởng khác'))
     or (category='ALLOWANCE' and kind in ('Phụ cấp ăn uống','Phụ cấp đi lại','Phụ cấp trách nhiệm','Phụ cấp khác')))
);
create index pay_additions_period on private.pay_additions(branch_id,month,id,revision desc);
alter table private.pay_additions enable row level security;
create view private.pay_additions_current with (security_invoker=true) as
  select distinct on (branch_id,month,id) * from private.pay_additions
  order by branch_id,month,id,revision desc;
revoke all on private.pay_additions,private.pay_additions_current from public,anon,authenticated,service_role;

-- payroll_read hashes the complete preview and payroll_change freezes that exact JSON.
-- Aggregate grants separately so joining multiple shifts cannot multiply them.
create or replace function private.pay_preview(p_branch uuid,p_month date,p_version integer,p_factor numeric)
returns jsonb language sql stable set search_path=pg_catalog as $$
  with source as (
    select t.employee_id,t.row_id,t.work_date,t.credited_minutes-t.overtime_minutes as regular,
      t.overtime_minutes as ot,coalesce(w.shift_name_snapshot,'Công bổ sung') ||
        case when t.zero_credit_reason is not null and exists(select from private.timesheet_zero_credit z
          where z.schedule_id=t.row_id and z.absent) then ' · Vắng không phép' else '' end as shift_name
    from public.timesheet_snapshot_rows t left join public.work_schedules w on w.id=t.row_id
    where t.branch_id=p_branch and t.month=p_month and t.version=p_version
  ), additions as (
    select employee_id,
      coalesce(sum(amount) filter(where category='BONUS'),0) as bonus,
      coalesce(sum(amount) filter(where category='ALLOWANCE'),0) as allowance,
      jsonb_agg(jsonb_build_object('id',id,'revision',revision,'category',category,'kind',kind,
        'amount',amount,'note',note) order by id) as items
    from private.pay_additions_current
    where branch_id=p_branch and month=p_month and not cancelled
    group by employee_id
  ), people as (
    -- Keep existing grants visible even after an employee leaves the branch.
    select employee_id from additions
    union
    select employee_id from source
    union
    select a.user_id from public.branch_assignments a join public.employees e on e.user_id=a.user_id
    join public.profiles p on p.id=e.user_id
    where a.branch_id=p_branch and p.role in ('EMPLOYEE','MANAGER') and e.is_active
      and a.ended_at is null and greatest(a.assigned_at,e.start_date)<p_month+interval '1 month'
  ), priced as (
    select u.employee_id,s.row_id,s.work_date,s.shift_name,coalesce(s.regular,0) as regular,coalesce(s.ot,0) as ot,
      r.effective,r.hourly,coalesce(s.regular,0)::numeric*coalesce(r.hourly,0) as base,
      coalesce(s.ot,0)::numeric*coalesce(r.hourly,0)*p_factor as extra
    from people u left join source s using(employee_id)
    left join lateral (
      select h.effective,h.hourly from private.pay_rates h where h.employee_id=u.employee_id
        and h.effective<=coalesce(s.work_date,(p_month+interval '1 month')::date-1)
      order by h.effective desc,h.id desc limit 1
    ) r on true
  ), totals as (
    select employee_id,sum(regular) as regular,sum(ot) as ot,count(*) filter(where regular+ot>0) as shifts,
      bool_or((hourly is null and (regular>0 or ot>0)) or regular<0 or ot<0) as missing,
      round(sum(base)/60) as normal_pay,round(sum(base+extra)/60) as total,
      jsonb_agg(jsonb_build_object('date',work_date,'shift',shift_name,'id',row_id,
        'regular',regular,'ot',ot,'effective',effective,'hourly',hourly,
        'amount',case when hourly is not null or regular+ot=0 then round((base+extra)/60,2) end) order by work_date,row_id) as lines
    from priced group by employee_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('employee',t.employee_id,'name',coalesce(p.full_name,e.employee_code),
    'code',e.employee_code,'branch',b.name,'regular',t.regular,'ot',t.ot,'shifts',t.shifts,
    'missing',t.missing,'lines',t.lines,'factor',p_factor,
    'normalPay',case when p_version is not null and not t.missing then t.normal_pay end,
    'otPay',case when p_version is not null and not t.missing then t.total-t.normal_pay end,
    'additions',coalesce(a.items,'[]'::jsonb),'bonus',coalesce(a.bonus,0),'allowance',coalesce(a.allowance,0),
    'total',case when p_version is not null and not t.missing then t.total+coalesce(a.bonus,0)+coalesce(a.allowance,0) end) order by t.employee_id),'[]'::jsonb)
  from totals t left join additions a on a.employee_id=t.employee_id join public.profiles p on p.id=t.employee_id
  left join public.employees e on e.user_id=t.employee_id join public.branches b on b.id=p_branch;
$$;

create function public.payroll_addition_change(
  p_branch uuid,p_month date,p_token text,p_action text,p_employees uuid[],
  p_item uuid default null,p_category text default null,p_kind text default null,
  p_amount numeric default null,p_note text default null
) returns void language plpgsql security definer set search_path=pg_catalog as $$
declare
  who uuid:=auth.uid();
  report jsonb;
  prior private.pay_additions%rowtype;
  memo text:=coalesce(btrim(p_note),'');
begin
  if public.phase3_is_admin() is not true then
    raise exception 'Chỉ Admin được quản lý khoản cộng.' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(84373,6);
  perform 1 from public.profiles where id=who and role='ADMIN' for share;
  if not found then raise exception 'Quyền quản trị đã thay đổi.' using errcode='42501'; end if;
  report:=public.payroll_read(p_branch,p_month);
  if report->>'status' not in ('INCOMPLETE','DRAFT') then
    raise exception 'Bảng lương đã chốt hoặc đã thanh toán.' using errcode='55000';
  end if;
  if p_token is distinct from report->>'token' then
    raise exception 'Bảng lương đã thay đổi. Hãy tải lại trước khi lưu.' using errcode='40001';
  end if;
  if coalesce(p_action,'') not in ('ADD','EDIT','CANCEL') or coalesce(cardinality(p_employees),0)=0
    or cardinality(p_employees)<>(select count(distinct person) from unnest(p_employees) person)
    or (p_action='ADD')<>(p_item is null) then
    raise exception 'Chọn nhân viên hợp lệ và không trùng lặp.' using errcode='22023';
  end if;
  if p_action<>'ADD' then
    select * into prior from private.pay_additions_current
      where branch_id=p_branch and month=p_month and id=p_item and not cancelled;
    if not found or cardinality(p_employees)<>1 or not (prior.employee_id=any(p_employees)) then
      raise exception 'Khoản cộng không thuộc nhân viên hoặc kỳ lương này.' using errcode='22023';
    end if;
    if p_action='CANCEL' then
      insert into private.pay_additions(id,revision,branch_id,month,employee_id,category,kind,amount,note,actor,cancelled)
        values(prior.id,prior.revision+1,p_branch,p_month,prior.employee_id,prior.category,prior.kind,prior.amount,prior.note,who,true);
      return;
    end if;
  end if;
  if p_amount is null or p_amount not between 1 and 9007199254740991 or trunc(p_amount)<>p_amount
    or length(memo)>500 or p_category is null or p_kind is null then
    raise exception 'Nhập số tiền nguyên dương và ghi chú tối đa 500 ký tự.' using errcode='22023';
  end if;
  -- A retained grant alone is not authority to add a new grant after a transfer.
  if p_action='ADD' and exists(
    select from unnest(p_employees) person
    where not exists(select from public.timesheet_snapshot_rows t
      where t.branch_id=p_branch and t.month=p_month and t.version=(report->>'version')::integer
        and t.employee_id=person)
      and not exists(select from public.branch_assignments a join public.employees e on e.user_id=a.user_id
        join public.profiles p on p.id=e.user_id
        where a.user_id=person and a.branch_id=p_branch and p.role in ('EMPLOYEE','MANAGER')
          and e.is_active and a.ended_at is null and greatest(a.assigned_at,e.start_date)<p_month+interval '1 month')
  ) then raise exception 'Có nhân viên ngoài bảng lương chi nhánh.' using errcode='22023'; end if;
  if exists(select from private.pay_additions_current a where a.branch_id=p_branch and a.month=p_month
      and a.employee_id=any(p_employees) and not a.cancelled and a.id is distinct from p_item
      and a.kind=p_kind and a.amount=p_amount and a.note=memo) then
    raise exception 'Khoản cộng giống hệt đã tồn tại. Không lưu thay đổi nào.' using errcode='22023';
  end if;
  if exists(select from jsonb_array_elements(report->'rows') item where (item->>'employee')::uuid=any(p_employees)
    and coalesce((item->>'total')::numeric,(item->>'bonus')::numeric+(item->>'allowance')::numeric)
        -coalesce(prior.amount,0)+p_amount>9007199254740991) then
    raise exception 'Tổng tiền vượt phạm vi hiển thị chính xác.' using errcode='22023';
  end if;
  insert into private.pay_additions(id,revision,branch_id,month,employee_id,category,kind,amount,note,actor)
    select coalesce(p_item,gen_random_uuid()),coalesce(prior.revision,0)+1,p_branch,p_month,person,
      p_category,p_kind,p_amount::bigint,memo,who from unnest(p_employees) person;
exception when check_violation then
  raise exception 'Nhóm hoặc loại khoản cộng không hợp lệ.' using errcode='22023';
end $$;
revoke all on function public.payroll_addition_change(uuid,date,text,text,uuid[],uuid,text,text,numeric,text)
  from public,anon,authenticated,service_role;
grant execute on function public.payroll_addition_change(uuid,date,text,text,uuid[],uuid,text,text,numeric,text)
  to authenticated;
commit;
