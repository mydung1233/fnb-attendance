begin;

alter table private.attendance_verification_results
  add column ipv4_evidence_source text,
  add constraint attendance_client_reported_ipv4_source check (
    (ipv4_evidence_source is null or (factor = 'PUBLIC_IPV4' and ipv4_evidence_source = 'CLIENT_REPORTED'))
    and (verifier_id <> 'mvp-device-ipify' or ipv4_evidence_source is not distinct from 'CLIENT_REPORTED')
  );
comment on column private.attendance_verification_results.ipv4_evidence_source is
  'CLIENT_REPORTED is a limited-assurance branch comparison and is never a socket-peer observation.';

insert into private.attendance_trusted_verifiers(verifier_id, factor) values
  ('mvp-device-ipify', 'PUBLIC_IPV4'), ('mvp-gps', 'GPS'),
  ('mvp-facenet512-fasnet', 'FACE_1_TO_1'), ('mvp-facenet512-fasnet', 'LIVENESS');

create function biometric_private.attendance_mvp_begin(actor uuid, attempt uuid, schedule_id uuid, action text, nonce bytea)
returns jsonb language sql security definer set search_path = pg_catalog as $$
  select private.attendance_submit(actor, attempt, schedule_id, action, sha256(nonce), null)
$$;

-- The enrollment service calls this only after its active liveness challenge has passed.
-- It supplies the authenticated actor, bound enrollment revision and server-created nonce.
create function biometric_private.attendance_mvp_finish(
  actor uuid, attempt uuid, schedule_id uuid, action text, nonce bytea, enrollment_revision bigint,
  reported_ipv4 text, latitude double precision, longitude double precision, accuracy double precision,
  sample_at timestamptz, mocked boolean
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  req private.attendance_requests%rowtype;
  challenge private.attendance_challenges%rowtype;
  branch public.branches%rowtype;
  ip inet;
  decision_at timestamptz;
  distance_m double precision;
  square double precision;
  reason text;
begin
  perform private.attendance_lock_actor(actor);
  select * into req from private.attendance_requests r where r.actor_uid = actor and r.idempotency_key = attempt;
  select * into challenge from private.attendance_challenges c where c.request_id = req.id;
  if challenge.id is null or req.schedule_id is distinct from schedule_id or req.action is distinct from action
    or challenge.nonce_digest is distinct from sha256(nonce) then
    return jsonb_build_object('outcome', 'REJECTED', 'reason_code', 'CHALLENGE_UNAVAILABLE');
  end if;
  if req.outcome <> 'PENDING' then return private.attendance_response(req); end if;

  perform pg_advisory_xact_lock(hashtextextended('face-enrollment:' || actor::text, 0));
  if not exists (select from biometric_private.enrollment_state(actor) e
      where e.status = 'ACTIVE' and e.revision = enrollment_revision) then
    return jsonb_build_object('outcome', 'REJECTED', 'reason_code', 'ENROLLMENT_CHANGED');
  end if;
  select * into branch from public.branches b where b.id = req.branch_id for no key update;
  decision_at := clock_timestamp();
  if challenge.expires_at <= decision_at or challenge.consumed_at is not null then
    return private.attendance_submit(actor, attempt, schedule_id, action, null, nonce);
  end if;

  -- Accept only canonical public dotted-quad hosts. No DNS, forwarding headers or peer addresses.
  if reported_ipv4 is not null and length(reported_ipv4) <= 15
    and reported_ipv4 ~ '^(0|[1-9][0-9]{0,2})([.](0|[1-9][0-9]{0,2})){3}$' then
    begin
      ip := reported_ipv4::inet;
    exception when invalid_text_representation then null;
    end;
  end if;
  if ip is null or host(ip) <> reported_ipv4 or exists (
    select from unnest(array['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8',
      '169.254.0.0/16','172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.31.196.0/24',
      '192.52.193.0/24','192.88.99.0/24','192.168.0.0/16','192.175.48.0/24',
      '198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3']::inet[]) blocked(net)
    where ip <<= blocked.net
  ) then reason := 'IP_OBSERVATION_INVALID';
  elsif branch.wifi_verification_enabled is distinct from true or branch.wifi_public_ipv4 is null then
    reason := 'MANDATORY_IP_UNCONFIGURED';
  elsif ip <> branch.wifi_public_ipv4 then reason := 'IP_MISMATCH';
  elsif mocked is true then reason := 'GPS_MOCKED';
  elsif (latitude between -90 and 90 and longitude between -180 and 180 and accuracy > 0
      and accuracy <= 30 and sample_at between challenge.issued_at and decision_at
      and sample_at >= decision_at - interval '30 seconds') is distinct from true then reason := 'GPS_INVALID_SAMPLE';
  end if;
  if reason is not null then return jsonb_build_object('outcome', 'REJECTED', 'reason_code', reason); end if;

  if branch.latitude is null or branch.longitude is null then
    return jsonb_build_object('outcome', 'REJECTED', 'reason_code', 'GPS_BRANCH_INVALID');
  end if;
  square := power(sin(radians(latitude - branch.latitude) / 2), 2) +
    cos(radians(latitude)) * cos(radians(branch.latitude)) *
    power(sin(radians(longitude - branch.longitude) / 2), 2);
  distance_m := 2 * 6371000 * asin(sqrt(least(1, greatest(0, square))));
  if distance_m + accuracy > branch.attendance_radius_m then
    return jsonb_build_object('outcome', 'REJECTED', 'reason_code', 'GPS_OUTSIDE_RADIUS');
  end if;

  insert into private.attendance_provider_transactions values (challenge.id, 'mvp-facenet512-fasnet', challenge.id::text);
  insert into private.attendance_verification_results(challenge_id, factor, verifier_id, verdict, verified_at,
    valid_until, gps_sample_at, gps_distance_m, gps_accuracy_m, provider_challenge_id, ipv4_evidence_source)
  values
    (challenge.id, 'GPS', 'mvp-gps', 'PASS', decision_at, least(challenge.expires_at, decision_at + interval '10 seconds'),
      sample_at, distance_m, accuracy, null, null),
    (challenge.id, 'PUBLIC_IPV4', 'mvp-device-ipify', 'PASS', decision_at, least(challenge.expires_at, decision_at + interval '10 seconds'),
      null, null, null, null, 'CLIENT_REPORTED'),
    (challenge.id, 'FACE_1_TO_1', 'mvp-facenet512-fasnet', 'PASS', decision_at, least(challenge.expires_at, decision_at + interval '10 seconds'),
      null, null, null, challenge.id, null),
    (challenge.id, 'LIVENESS', 'mvp-facenet512-fasnet', 'PASS', decision_at, least(challenge.expires_at, decision_at + interval '10 seconds'),
      null, null, null, challenge.id, null);
  return private.attendance_submit(actor, attempt, schedule_id, action, null, nonce);
end;
$$;

revoke all on function biometric_private.attendance_mvp_begin(uuid, uuid, uuid, text, bytea),
  biometric_private.attendance_mvp_finish(uuid, uuid, uuid, text, bytea, bigint, text, double precision,
    double precision, double precision, timestamptz, boolean) from public, anon, authenticated, service_role;
grant execute on function biometric_private.attendance_mvp_begin(uuid, uuid, uuid, text, bytea),
  biometric_private.attendance_mvp_finish(uuid, uuid, uuid, text, bytea, bigint, text, double precision,
    double precision, double precision, timestamptz, boolean) to face_enrollment_executor;

commit;
