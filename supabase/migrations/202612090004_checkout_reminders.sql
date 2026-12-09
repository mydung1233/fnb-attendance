begin;

-- Keep the existing shift-start dispatcher and its privileges behind the same public RPC.
alter function public.shift_push_claim() set schema private;
revoke execute on function private.shift_push_claim() from public, anon, authenticated, service_role;

create view private.checkout_reminder_candidates as
select a.employee_id as user_id, w.id as schedule_id, w.scheduled_start_at, w.updated_at,
  concat(w.id,':',d.event_type,':',floor(extract(epoch from a.checkout_deadline_at)*1000)) as id,
  d.due, d.expires,
  jsonb_build_object('uid',a.employee_id,'scheduleId',w.id,'type',d.event_type,
    'at',floor(extract(epoch from d.due)*1000),'expires',floor(extract(epoch from d.expires)*1000),
    'title',d.title,'body',d.body,
    'id',concat(w.id,':',d.event_type,':',floor(extract(epoch from a.checkout_deadline_at)*1000))) as payload
from public.attendance_sessions a
join public.work_schedules w on w.id=a.schedule_id and w.employee_id=a.employee_id and w.status='SCHEDULED'
join public.branches b on b.id=a.branch_id and b.is_active
join public.profiles p on p.id=a.employee_id and p.role in ('EMPLOYEE','MANAGER')
join public.employees emp on emp.user_id=a.employee_id and emp.is_active
left join public.shift_notification_preferences pref on pref.user_id=a.employee_id
cross join lateral (values
  ('CHECKOUT_END',w.scheduled_end_at,a.checkout_deadline_at,
    'Đã đến giờ kết thúc ca!',format('%s tại %s đã đến giờ kết thúc. Hãy Check-out tại chi nhánh.',w.shift_name_snapshot,b.name)),
  ('CHECKOUT_DEADLINE',a.checkout_deadline_at-interval '15 minutes',a.checkout_deadline_at,
    'Bạn chưa Check-out!',format('Hạn Check-out ca %s tại %s là %s.',w.shift_name_snapshot,b.name,to_char(a.checkout_deadline_at at time zone 'Asia/Ho_Chi_Minh','HH24:MI'))),
  ('CHECKOUT_MISSING',a.checkout_deadline_at+interval '1 millisecond',a.checkout_deadline_at+interval '24 hours',
    'Bạn đã quên Check-out',format('Ca %s tại %s đã quá hạn Check-out. Bạn có thể gửi yêu cầu bổ sung chấm công.',w.shift_name_snapshot,b.name))
) d(event_type,due,expires,title,body)
where a.state in ('OPEN','MISSING_CHECKOUT') and a.checked_out_at is null and a.checked_in_at < d.due
  and coalesce(pref.enabled,true)
  and not exists (select from public.employee_requests r where r.schedule_id=a.schedule_id and r.kind='ADJUSTMENT'
    and r.status='APPROVED' and r.proposed_out is not null
    and (r.supplemental_type is null or r.supplemental_type in ('MISSING_OUT','CORRECTION')));
revoke all on private.checkout_reminder_candidates from public, anon, authenticated, service_role;

create function public.shift_push_claim()
returns table(id uuid,token text,payload jsonb)
language plpgsql security definer set search_path = pg_catalog as $$
declare
  tick timestamptz := clock_timestamp();
  actor uuid;
begin
  -- Reuse the same actor lock, transition and audit as the biometric transaction.
  for actor in select distinct a.employee_id from public.attendance_sessions a
    where a.state='OPEN' and a.checkout_deadline_at<tick order by a.employee_id limit 100
  loop
    perform private.attendance_lock_actor(actor);
    perform private.attendance_close_overdue_locked(actor,tick);
  end loop;

  insert into public.shift_notification_events(user_id,id,schedule_id,schedule_start,schedule_version,created_at,payload)
  select c.user_id,c.id,c.schedule_id,c.scheduled_start_at,c.updated_at,c.due,c.payload
  from private.checkout_reminder_candidates c where c.due<=tick and c.due>tick-interval '2 minutes' and c.expires>tick
  on conflict do nothing;

  -- The existing claim function also populates the shared per-device queue.
  return query select s.id,s.token,s.payload from private.shift_push_claim() s;

  return query
  with eligible as (
    select d.id,c.payload from private.shift_push_deliveries d
    join private.shift_push_devices p on p.token=d.token and p.user_id=d.user_id and p.active
    join auth.sessions s on s.id=p.session_id and s.user_id=p.user_id
    join public.shift_notification_events e on e.user_id=d.user_id and e.id=d.event_id
    join private.checkout_reminder_candidates c on c.schedule_id=e.schedule_id and c.user_id=e.user_id and c.id=e.id
      and c.due=e.created_at
    where d.state='QUEUED' and d.next_at<=tick and d.attempts<3 and c.expires>tick
      and c.due>tick-interval '4 minutes' and c.due<=tick
    order by c.due,d.id limit 50 for update of d skip locked
  )
  update private.shift_push_deliveries d set state='SENDING',attempts=d.attempts+1,claimed_at=tick,next_at=tick+interval '5 minutes'
  from eligible x where d.id=x.id returning d.id,d.token,x.payload;
end;
$$;
revoke execute on function public.shift_push_claim() from public, anon, authenticated, service_role;
grant execute on function public.shift_push_claim() to service_role;

commit;
