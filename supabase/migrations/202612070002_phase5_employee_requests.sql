begin;

create table public.employee_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null,
  schedule_id uuid not null,
  branch_id uuid not null,
  kind text not null check (kind in ('LEAVE', 'ADJUSTMENT')),
  reason text not null check (char_length(reason) between 1 and 500),
  proposed_in timestamptz,
  proposed_out timestamptz,
  status text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  created_at timestamptz not null default clock_timestamp(),
  decided_at timestamptz,
  decided_by uuid references public.profiles(id),
  foreign key (schedule_id, employee_id, branch_id)
    references public.work_schedules(id, employee_id, branch_id) on delete restrict,
  check ((status = 'PENDING' and decided_at is null and decided_by is null)
    or (status <> 'PENDING' and decided_at is not null and decided_by is not null)),
  check ((kind = 'LEAVE' and proposed_in is null and proposed_out is null)
    or (kind = 'ADJUSTMENT' and proposed_in is not null and proposed_out is not null
      and isfinite(proposed_in) and isfinite(proposed_out) and proposed_in < proposed_out))
);
create unique index employee_requests_one_active_per_shift on public.employee_requests(schedule_id)
  where status in ('PENDING', 'APPROVED');
create index employee_requests_employee_time on public.employee_requests(employee_id, created_at desc);
create index employee_requests_branch_time on public.employee_requests(branch_id, created_at desc);
alter table public.employee_requests enable row level security;
revoke all on public.employee_requests from public, anon, authenticated, service_role;
grant select on public.employee_requests to authenticated;
create policy employee_request_read on public.employee_requests for select to authenticated
  using (employee_id = auth.uid() or public.phase3_can_manage_branch(branch_id));

create function public.employee_request_create(p_schedule uuid, p_kind text, p_reason text,
  p_in timestamptz default null, p_out timestamptz default null)
returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid();
  shift public.work_schedules%rowtype;
  request_id uuid;
begin
  if actor is null or not exists (select from public.profiles p join public.employees e on e.user_id = p.id
       where p.id = actor and p.role in ('EMPLOYEE', 'MANAGER') and e.is_active) then
    raise exception 'REQUEST_FORBIDDEN' using errcode = '42501';
  end if;
  select * into shift from public.work_schedules s
    where s.id = p_schedule and s.employee_id = actor and s.status = 'SCHEDULED' for share;
  if not found then raise exception 'SCHEDULE_UNAVAILABLE' using errcode = '42501'; end if;
  if p_kind = 'LEAVE' and (shift.scheduled_start_at <= clock_timestamp() or p_in is not null or p_out is not null) then
    raise exception 'INVALID_LEAVE';
  elsif p_kind = 'ADJUSTMENT' and (shift.scheduled_end_at > clock_timestamp() or p_in is null or p_out is null
      or not isfinite(p_in) or not isfinite(p_out) or p_in >= p_out or p_out > clock_timestamp()
      or p_in < shift.scheduled_start_at - interval '2 hours' or p_out > shift.scheduled_end_at + interval '2 hours') then
    raise exception 'INVALID_ADJUSTMENT';
  end if;
  insert into public.employee_requests(employee_id, schedule_id, branch_id, kind, reason, proposed_in, proposed_out)
    values (actor, shift.id, shift.branch_id, p_kind, btrim(p_reason), p_in, p_out) returning id into request_id;
  return request_id;
end;
$$;

create function public.employee_request_decide(p_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid();
  req public.employee_requests%rowtype;
  shift public.work_schedules%rowtype;
begin
  select * into req from public.employee_requests where id = p_id;
  if req.id is null or actor is null or p_approve is null or actor = req.employee_id
    or not public.phase3_can_manage_branch(req.branch_id) then
    raise exception 'REQUEST_FORBIDDEN' using errcode = '42501';
  end if;
  if p_approve then
    select * into shift from public.work_schedules where id = req.schedule_id for share;
  end if;
  select * into strict req from public.employee_requests where id = p_id for update;
  if not public.phase3_can_manage_branch(req.branch_id) then
    raise exception 'REQUEST_FORBIDDEN' using errcode = '42501';
  end if;
  if req.status <> 'PENDING' then raise exception 'REQUEST_ALREADY_DECIDED' using errcode = '40001'; end if;
  if p_approve then
    if shift.status <> 'SCHEDULED' or (req.kind = 'LEAVE' and shift.scheduled_start_at <= clock_timestamp())
      or (req.kind = 'ADJUSTMENT' and (shift.scheduled_end_at > clock_timestamp()
        or req.proposed_in < shift.scheduled_start_at - interval '2 hours'
        or req.proposed_out > shift.scheduled_end_at + interval '2 hours')) then
      raise exception 'SCHEDULE_CHANGED' using errcode = '22023';
    end if;
  end if;
  update public.employee_requests set status = case when p_approve then 'APPROVED' else 'REJECTED' end,
    decided_at = clock_timestamp(), decided_by = actor where id = req.id;
end;
$$;
revoke all on function public.employee_request_create(uuid, text, text, timestamptz, timestamptz),
  public.employee_request_decide(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.employee_request_create(uuid, text, text, timestamptz, timestamptz),
  public.employee_request_decide(uuid, boolean) to authenticated;

commit;
