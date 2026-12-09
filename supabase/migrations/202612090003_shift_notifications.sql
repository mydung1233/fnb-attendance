begin;

create table public.shift_notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  enabled boolean not null default true,
  lead integer not null default 30 check (lead in (15,30,60,120)),
  repeat boolean not null default true,
  changes boolean not null default true
);
alter table public.shift_notification_preferences enable row level security;
revoke all on public.shift_notification_preferences from public, anon, authenticated, service_role;
grant select, insert, update on public.shift_notification_preferences to authenticated;
create policy own_shift_notification_preferences on public.shift_notification_preferences
  for all to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (
    select from public.profiles p where p.id = user_id and p.role in ('EMPLOYEE','MANAGER')
  ));

create table public.shift_notification_events (
  user_id uuid not null references public.profiles(id) on delete cascade,
  id text not null,
  schedule_id uuid not null references public.work_schedules(id) on delete cascade,
  offset_minutes integer,
  schedule_start timestamptz not null,
  schedule_version timestamptz not null,
  created_at timestamptz not null,
  payload jsonb not null,
  primary key (user_id,id)
);
create index shift_notification_events_feed on public.shift_notification_events (user_id,created_at desc);
create index shift_notification_events_due on public.shift_notification_events (created_at);
create index work_schedules_shift_reminder_start on public.work_schedules (scheduled_start_at)
  where status='SCHEDULED';
alter table public.shift_notification_events enable row level security;
revoke all on public.shift_notification_events from public, anon, authenticated, service_role;
grant select on public.shift_notification_events to authenticated;
create policy own_shift_notification_events on public.shift_notification_events for select to authenticated
  using (user_id = (select auth.uid()));

create table private.shift_push_devices (
  token text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  session_id uuid not null,
  registered_at timestamptz not null default now(),
  active boolean not null default true
);
create index shift_push_devices_user on private.shift_push_devices (user_id) where active;

create table private.shift_push_deliveries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  event_id text not null,
  token text not null references private.shift_push_devices(token) on delete cascade,
  state text not null default 'QUEUED' check (state in ('QUEUED','SENDING','RECEIPT','DONE','FAILED')),
  attempts integer not null default 0,
  receipt_attempts integer not null default 0,
  next_at timestamptz not null default now(),
  claimed_at timestamptz,
  ticket text,
  unique (user_id,event_id,token),
  foreign key (user_id,event_id) references public.shift_notification_events(user_id,id) on delete cascade
);
create index shift_push_deliveries_due on private.shift_push_deliveries (state,next_at);
alter table private.shift_push_devices enable row level security;
alter table private.shift_push_deliveries enable row level security;
revoke all on private.shift_push_devices, private.shift_push_deliveries from public, anon, authenticated, service_role;

create function public.shift_push_register(p_user_id uuid,p_token text,p_previous_token text default null)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid();
  sid uuid := (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')::uuid;
begin
  if actor is null or actor is distinct from p_user_id or sid is null
    or not exists (select from auth.sessions s where s.id=sid and s.user_id=actor)
    or not exists (select from public.profiles p where p.id=actor and p.role in ('EMPLOYEE','MANAGER'))
  then raise exception 'SHIFT_PUSH_FORBIDDEN' using errcode='42501'; end if;
  if p_token is null or p_token !~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{8,200}\]$'
  then raise exception 'SHIFT_PUSH_TOKEN_INVALID' using errcode='22023'; end if;
  update private.shift_push_devices set active=false
  where token=p_previous_token and token<>p_token and user_id=actor;
  insert into private.shift_push_devices(token,user_id,session_id) values(p_token,actor,sid)
    on conflict(token) do update set user_id=actor, session_id=sid, active=true, registered_at=clock_timestamp();
end;
$$;

create function public.shift_push_revoke(p_token text)
returns void language sql security definer set search_path = pg_catalog as $$
  update private.shift_push_devices set active=false
  where token=p_token and user_id=auth.uid() and session_id =
    (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')::uuid;
$$;

-- This view is server-only. Shared eligibility is checked both when an event is
-- created and when work is claimed for delivery.
create view private.shift_notification_eligible as
select w.id,w.employee_id,w.branch_id,w.shift_name_snapshot,w.scheduled_start_at,w.updated_at,
  b.name as branch_name, coalesce(p.enabled,true) enabled, coalesce(p.lead,30) lead,
  coalesce(p.repeat,true) repeat, coalesce(p.changes,true) changes,
  exists (select from public.attendance_sessions a where a.schedule_id=w.id and a.checked_in_at is not null) attended
from public.work_schedules w
join public.profiles pe on pe.id=w.employee_id and pe.role in ('EMPLOYEE','MANAGER')
join public.employees emp on emp.user_id=w.employee_id and emp.is_active
join public.branches b on b.id=w.branch_id and b.is_active
left join public.shift_notification_preferences p on p.user_id=w.employee_id
where w.status='SCHEDULED' and w.scheduled_start_at > statement_timestamp()
  and not exists (select from public.employee_requests r where r.schedule_id=w.id
    and r.kind='LEAVE' and r.status='APPROVED');
revoke all on private.shift_notification_eligible from public, anon, authenticated, service_role;

create function public.shift_push_claim()
returns table(id uuid,token text,payload jsonb)
language plpgsql security definer set search_path = pg_catalog as $$
declare tick timestamptz := clock_timestamp();
begin
  insert into public.shift_notification_events(user_id,id,schedule_id,offset_minutes,schedule_start,schedule_version,created_at,payload)
  select w.employee_id,k.event_id,w.id,d.lead,w.scheduled_start_at,w.updated_at,d.due,
    jsonb_build_object('id',k.event_id,'uid',w.employee_id,'scheduleId',w.id,
      'type',case when d.lead is null then 'SHIFT_CHANGE' else 'SHIFT_REMINDER' end,
      'at',floor(extract(epoch from d.due)*1000),
      'expires',floor(extract(epoch from w.scheduled_start_at)*1000),
      'title',case when d.lead is null then 'Lịch làm việc đã cập nhật'
        when d.lead=5 then 'Còn 5 phút đến giờ làm việc' else 'Sắp đến ca làm việc!' end,
      'body',case when d.lead is null then format('%s bắt đầu lúc %s tại %s.',w.shift_name_snapshot,k.local_time,w.branch_name)
        when d.lead=5 then format('%s bắt đầu lúc %s tại %s. Đừng quên Check-in khi đến chi nhánh.',w.shift_name_snapshot,k.local_time,w.branch_name)
        else format('%s của bạn sẽ bắt đầu sau %s phút, lúc %s tại %s. Hãy chuẩn bị đến nơi làm việc nhé!',
          w.shift_name_snapshot,d.lead,k.local_time,w.branch_name) end)
  from private.shift_notification_eligible w
  cross join lateral (values (w.lead,w.scheduled_start_at-make_interval(mins=>w.lead),w.enabled and not w.attended),
    (5,w.scheduled_start_at-interval '5 minutes',w.enabled and w.repeat and not w.attended),
    (null::integer,w.updated_at,w.changes)) d(lead,due,enabled)
  cross join lateral (select concat(w.id,':',coalesce(d.lead::text,'change'),':',
    floor(extract(epoch from case when d.lead is null then w.updated_at else w.scheduled_start_at end)*1000)) event_id,
    to_char(w.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh','HH24:MI') local_time) k
  where d.enabled and d.due <= tick and d.due > tick - interval '2 minutes'
  on conflict do nothing;

  insert into private.shift_push_deliveries(user_id,event_id,token)
  select e.user_id,e.id,p.token from public.shift_notification_events e
  join private.shift_push_devices p on p.user_id=e.user_id and p.active and p.registered_at <= e.created_at
  join auth.sessions s on s.id=p.session_id and s.user_id=p.user_id
  where e.created_at > tick - interval '2 minutes'
  on conflict do nothing;

  -- Never replay uncertain sends. Explicit provider rejections can be retried.
  update private.shift_push_deliveries d set state='FAILED'
  where (d.state='SENDING' and d.next_at < tick)
    or (d.state in ('QUEUED','RECEIPT') and d.next_at < tick - interval '1 day');

  return query
  with eligible as (
    select d.id,e.payload from private.shift_push_deliveries d
    join private.shift_push_devices p on p.token=d.token and p.user_id=d.user_id and p.active
    join auth.sessions s on s.id=p.session_id and s.user_id=p.user_id
    join public.shift_notification_events e on e.user_id=d.user_id and e.id=d.event_id
    join private.shift_notification_eligible w on w.id=e.schedule_id and w.employee_id=e.user_id
      and w.scheduled_start_at=e.schedule_start and w.updated_at=e.schedule_version
    where d.state='QUEUED' and d.next_at<=tick and d.attempts<3
      and e.created_at > tick - interval '4 minutes' and w.scheduled_start_at > tick
      and (case when e.offset_minutes is null then w.changes
        else w.enabled and not w.attended and
          (e.offset_minutes=w.lead or (e.offset_minutes=5 and w.repeat)) end)
    order by e.created_at,d.id limit 50 for update of d skip locked
  )
  update private.shift_push_deliveries d set state='SENDING', attempts=d.attempts+1, claimed_at=tick, next_at=tick+interval '5 minutes'
  from eligible x where d.id=x.id returning d.id,d.token,x.payload;
end;
$$;

create function public.shift_push_receipts()
returns table(id uuid,ticket text)
language sql security definer set search_path = pg_catalog as $$
  with due as (
    select d.id from private.shift_push_deliveries d where d.state='RECEIPT'
      and d.next_at<=now() and d.receipt_attempts<5 order by d.next_at limit 100 for update skip locked
  )
  update private.shift_push_deliveries d set receipt_attempts=d.receipt_attempts+1, next_at=now()+interval '15 minutes'
  from due where d.id=due.id returning d.id,d.ticket;
$$;

create function public.shift_push_result(p_id uuid,p_result text,p_ticket text default null)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare delivery private.shift_push_deliveries%rowtype;
begin
  select * into delivery from private.shift_push_deliveries where id=p_id for update;
  if not found or delivery.state not in ('SENDING','RECEIPT') then return; end if;
  if p_result='invalid' then
    update private.shift_push_devices set active=false where token=delivery.token and user_id=delivery.user_id
      and registered_at <= delivery.claimed_at;
  end if;
  update private.shift_push_deliveries set
    state=case
      when p_result='ticket' and delivery.state='SENDING' and p_ticket is not null then 'RECEIPT'
      when p_result='ok' then 'DONE'
      when p_result='retry' and delivery.state='SENDING' and delivery.attempts<3 then 'QUEUED'
      when p_result='waiting' and delivery.state='RECEIPT' and delivery.receipt_attempts<5 then 'RECEIPT'
      else 'FAILED' end,
    ticket=coalesce(p_ticket,delivery.ticket),
    next_at=case when p_result='ticket' then now()+interval '15 minutes'
      when p_result='retry' then now()+make_interval(secs=>delivery.attempts*30)
      else delivery.next_at end
  where id=p_id;
end;
$$;

create function public.shift_push_prune()
returns void language plpgsql security definer set search_path = pg_catalog as $$
begin
  delete from public.shift_notification_events where created_at < now()-interval '30 days';
  delete from private.shift_push_devices p where not p.active or not exists (
    select from auth.sessions s where s.id=p.session_id and s.user_id=p.user_id
  );
end;
$$;

revoke execute on function public.shift_push_register(uuid,text,text),public.shift_push_revoke(text)
  from public,anon,authenticated,service_role;
grant execute on function public.shift_push_register(uuid,text,text),public.shift_push_revoke(text) to authenticated;

revoke execute on function public.shift_push_claim(),public.shift_push_receipts(),public.shift_push_result(uuid,text,text),
  public.shift_push_prune() from public,anon,authenticated,service_role;
grant execute on function public.shift_push_claim(),public.shift_push_receipts(),public.shift_push_result(uuid,text,text),
  public.shift_push_prune() to service_role;

commit;
