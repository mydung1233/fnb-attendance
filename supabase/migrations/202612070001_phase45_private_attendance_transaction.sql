begin;

-- Supersedes the deferred 202612050001 boundary on the deployed Phase 4A baseline.
-- Preserve the existing state machine while removing its remote entry point.
revoke all on function public.attendance_submit(uuid, uuid, uuid, text, bytea, bytea)
  from public, anon, authenticated, service_role;
alter function public.attendance_submit(uuid, uuid, uuid, text, bytea, bytea) set schema private;
revoke all on function public.attendance_close_overdue(uuid) from public, anon, authenticated, service_role;
do $$
begin
  if exists (select from pg_roles where rolname = 'authenticator') then
    revoke all on function private.attendance_submit(uuid, uuid, uuid, text, bytea, bytea),
      public.attendance_close_overdue(uuid) from authenticator;
  end if;
end;
$$;

create function private.attendance_finalize_with_peer(
  actor uuid, attempt uuid, schedule_id uuid, action text, nonce bytea,
  observed_ip inet, observed_at timestamptz
) returns jsonb language plpgsql set search_path = pg_catalog as $$
declare
  req private.attendance_requests%rowtype;
  challenge private.attendance_challenges%rowtype;
  branch public.branches%rowtype;
  decision_at timestamptz;
begin
  if actor is null or attempt is null or schedule_id is null or action is null
    or action not in ('CHECK_IN', 'CHECK_OUT') or octet_length(nonce) is distinct from 32 then
    raise exception 'Invalid attendance request' using errcode = '22023';
  end if;
  perform private.attendance_lock_actor(actor);
  select * into req from private.attendance_requests r
    where r.actor_uid = actor and r.idempotency_key = attempt;
  if req.id is null or req.schedule_id is distinct from schedule_id or req.action is distinct from action then
    return jsonb_build_object('outcome', 'REJECTED', 'reason_code', 'CHALLENGE_UNAVAILABLE');
  end if;
  select * into challenge from private.attendance_challenges c where c.request_id = req.id;
  if challenge.id is null or challenge.nonce_digest is distinct from sha256(nonce) then
    return jsonb_build_object('outcome', 'REJECTED', 'reason_code', 'CHALLENGE_UNAVAILABLE');
  end if;
  if req.outcome <> 'PENDING' then return private.attendance_response(req); end if;

  select * into branch from public.branches b where b.id = req.branch_id for no key update;
  decision_at := clock_timestamp();
  if challenge.expires_at <= decision_at or challenge.consumed_at is not null then
    return private.attendance_submit(actor, attempt, schedule_id, action, null, nonce);
  end if;
  if observed_ip is null or family(observed_ip) <> 4 or masklen(observed_ip) <> 32
    or observed_at is null or not isfinite(observed_at) or observed_at < challenge.issued_at
    or observed_at > decision_at or decision_at >= observed_at + interval '10 seconds'
    or exists (select from unnest(array['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8',
      '169.254.0.0/16','172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.31.196.0/24',
      '192.52.193.0/24','192.88.99.0/24','192.168.0.0/16','192.175.48.0/24',
      '198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3']::inet[]) as blocked(net)
      where observed_ip <<= blocked.net) then
    return jsonb_build_object('outcome', 'REJECTED', 'reason_code', 'PUBLIC_IPV4_TRUST_NOT_ESTABLISHED');
  end if;
  if branch.wifi_verification_enabled is distinct from true or branch.wifi_public_ipv4 is null then
    return jsonb_build_object('outcome', 'REJECTED', 'reason_code', 'MANDATORY_IP_UNCONFIGURED');
  end if;
  if branch.wifi_public_ipv4 <> observed_ip then
    return jsonb_build_object('outcome', 'REJECTED', 'reason_code', 'IP_MISMATCH');
  end if;

  -- Never consume pre-existing IP evidence. Stage it exclusively in this invocation.
  delete from private.attendance_verification_results r where r.challenge_id = challenge.id and r.factor = 'PUBLIC_IPV4';
  insert into private.attendance_verification_results(challenge_id, factor, verifier_id, verdict, verified_at, valid_until)
    values (challenge.id, 'PUBLIC_IPV4', 'direct-https-peer', 'PASS', observed_at,
      least(challenge.expires_at, observed_at + interval '10 seconds'));
  -- The state machine checks freshness again after its schedule/session/challenge locks.
  return private.attendance_submit(actor, attempt, schedule_id, action, null, nonce);
end;
$$;

-- No verifier seed, write API or runtime grants in this migration.
revoke all on function private.attendance_finalize_with_peer(uuid, uuid, uuid, text, bytea, inet, timestamptz)
  from public, anon, authenticated, service_role;

commit;
