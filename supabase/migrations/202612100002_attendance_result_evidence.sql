begin;

-- Personal history for managers remains readable after a branch reassignment.
create policy attendance_manager_own_read on public.attendance_sessions for select to authenticated
  using (employee_id = auth.uid() and public.has_role('MANAGER'));

create policy attendance_own_historical_schedule_read on public.work_schedules for select to authenticated
  using (employee_id = auth.uid() and (public.has_role('EMPLOYEE') or public.has_role('MANAGER'))
    and exists (select from public.attendance_sessions s where s.schedule_id = work_schedules.id
      and s.employee_id = auth.uid()));

-- Only the owner can read summaries of the accepted attempts attached to their session.
-- Keep private evidence, provider identifiers, and observations out of the result.
create function public.attendance_read_result_evidence(p_session_id uuid)
returns table (event_type text, branch_name text, gps_verified boolean, ipv4_client_reported_match boolean,
  face_verified boolean, liveness_verified boolean)
language sql stable security definer set search_path = pg_catalog as $$
  select event.kind, b.name,
    coalesce(bool_or(v.factor = 'GPS' and v.verdict = 'PASS'), false),
    coalesce(bool_or(v.factor = 'PUBLIC_IPV4' and v.verdict = 'PASS'
      and v.ipv4_evidence_source = 'CLIENT_REPORTED'), false),
    coalesce(bool_or(v.factor = 'FACE_1_TO_1' and v.verdict = 'PASS'
      and v.verifier_id = 'mvp-facenet512-fasnet'), false),
    coalesce(bool_or(v.factor = 'LIVENESS' and v.verdict = 'PASS'
      and v.verifier_id = 'mvp-facenet512-fasnet'), false)
  from public.attendance_sessions s
  join public.branches b on b.id = s.branch_id
  cross join lateral (values
    ('CHECKED_IN', 'CHECK_IN', s.checked_in_at),
    ('CHECKED_OUT', 'CHECK_OUT', s.checked_out_at)
  ) event(kind, action, recorded_at)
  left join private.attendance_session_audit a on a.schedule_id = s.schedule_id
    and a.event_type = event.kind and a.occurred_at = event.recorded_at and a.actor_uid = s.employee_id
  left join private.attendance_requests r on r.id = a.request_id and r.outcome = 'ACCEPTED'
    and r.actor_uid = s.employee_id and r.session_schedule_id = s.schedule_id and r.action = event.action
  left join private.attendance_challenges c on c.request_id = r.id and c.consumed_at is not null
  left join private.attendance_verification_results v on v.challenge_id = c.id
    and v.verified_at >= c.issued_at and v.verified_at <= event.recorded_at and v.valid_until > event.recorded_at
  where s.schedule_id = p_session_id and s.employee_id = auth.uid()
    and (public.has_role('EMPLOYEE') or public.has_role('MANAGER')) and event.recorded_at is not null
  group by event.kind, b.name;
$$;

revoke all on function public.attendance_read_result_evidence(uuid) from public, anon, authenticated, service_role;
grant execute on function public.attendance_read_result_evidence(uuid) to authenticated;

commit;
