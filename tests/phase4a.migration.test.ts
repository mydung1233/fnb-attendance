import { readFileSync } from 'node:fs';

const sql = readFileSync('supabase/migrations/202612040001_phase4a_attendance.sql', 'utf8');
const phase3 = readFileSync('supabase/migrations/202612020002_phase3_shift_scheduling.sql', 'utf8');

describe('Phase 4A migration source', () => {
  it('installs one versioned policy and no approved verifier', () => {
    expect(sql).toContain("(1, clock_timestamp(), 'Asia/Ho_Chi_Minh', 15, 5, 60, 120, 180, 30, 30, 60, 7)");
    expect(sql).not.toMatch(/insert into private\.attendance_trusted_verifiers/i);
    expect(sql).not.toMatch(/grant\s+(insert|update|all)\b/i);
  });

  it('keeps write RPCs server-only and private data out of client grants', () => {
    expect(sql).toMatch(/grant execute on function public\.attendance_submit\([^;]+attendance_close_overdue\(uuid\) to service_role;/);
    expect(sql).toMatch(/attendance_read_session_audit\(uuid\) from public, anon, authenticated, service_role;/);
    expect(sql).toContain('revoke all on schema private from public, anon, authenticated');
    expect(sql).toContain('grant select on public.attendance_sessions to authenticated');
    expect(sql).not.toMatch(/grant .* on (?:table )?private\./i);
  });

  it('enforces historical identity, state and deduplication at the table level', () => {
    expect(sql).toContain('references public.work_schedules(id, employee_id, branch_id) on delete restrict');
    expect(sql).toContain('references public.branch_assignments(id, user_id, branch_id) on delete restrict');
    expect(sql).toContain('checked_out_at > checked_in_at and checked_out_at <= checkout_deadline_at');
    expect(sql).toContain("attendance_one_open on public.attendance_sessions(employee_id) where state = 'OPEN'");
    expect(sql).toContain('unique (actor_uid, idempotency_key)');
    expect(sql).toContain('unique (provider, transaction_ref)');
    expect(sql).toContain("old.outcome = 'PENDING' and new.outcome <> 'PENDING'");
  });

  it('keeps the approved inclusive and strict boundaries distinct', () => {
    for (const predicate of [
      'now_at < schedule.scheduled_start_at - make_interval(mins => policy.early_in_minutes)',
      'now_at > schedule.scheduled_start_at + make_interval(mins => policy.last_in_minutes)',
      'now_at >= schedule.scheduled_end_at',
      'now_at > schedule.scheduled_start_at + make_interval(mins => policy.late_in_minutes)',
      'now_at <= session.checked_in_at',
      'now_at > session.checkout_deadline_at',
      'checkout_deadline_at < p_now',
      'now_at >= challenge.expires_at',
      'result.gps_distance_m + result.gps_accuracy_m <= branch.attendance_radius_m',
    ]) expect(sql).toContain(predicate);
  });

  it('preserves the Phase 3 update and cancel contracts apart from the attendance guard', () => {
    const start = 'create or replace function public.phase3_work_schedule_update(';
    const end = 'create or replace function public.phase3_list_schedule_validity(';
    const base = phase3.slice(phase3.indexOf(start), phase3.indexOf(end)).trim();
    const guard = /  if exists \(select 1 from public\.attendance_sessions where schedule_id = requested_schedule_id\) then\r?\n    raise exception 'Schedule already has attendance' using errcode = '23514';\r?\n  end if;\r?\n/g;
    const replacement = sql.slice(sql.indexOf(start), sql.lastIndexOf('commit;'));
    expect(replacement.match(guard)).toHaveLength(2);
    expect(replacement.replace(guard, '').replace(/\r\n/g, '\n').trim()).toBe(base.replace(/\r\n/g, '\n'));
    expect(sql).toContain('create trigger attendance_protect_schedule before update or delete');
  });

  it('keeps lock order and checks evidence before the attendance write', () => {
    const submit = sql.slice(sql.indexOf('create function public.attendance_submit'));
    const order = ['attendance_lock_actor(p_actor_uid)', 'for no key update',
      'branch_id = branch_id_before for update', 'employee_id = p_actor_uid for update',
      'now_at := clock_timestamp()', 'valid_factors <> 4', 'set consumed_at = now_at',
      'insert into public.attendance_sessions', 'insert into private.attendance_session_audit'];
    const positions = order.map((marker) => submit.indexOf(marker));
    expect(positions.every((position, index) => position >= 0 && (index === 0 || position > positions[index - 1]))).toBe(true);
    expect(sql).toContain('pg_advisory_xact_lock(hashtextextended(p_actor::text, 0))');
  });

  it('records separate issuance and decision policies without exposing them', () => {
    expect(sql).toContain("check ((outcome = 'PENDING') = (decision_policy_version is null))");
    expect(sql).toContain('references private.attendance_requests(id, issuance_policy_version)');
    expect(sql).toContain('challenge.policy_version is distinct from policy.version');
    expect(sql.match(/decision_policy_version = policy.version/g)).toHaveLength(2);
    const response = sql.slice(sql.indexOf('create function private.attendance_response'),
      sql.indexOf('create function public.attendance_submit'));
    expect(response).not.toMatch(/issuance_policy_version|decision_policy_version/);
  });

  it('binds the shift snapshots and compares context null-safely', () => {
    const context = sql.slice(sql.indexOf('create function private.attendance_context_digest'),
      sql.indexOf('create function private.attendance_close_overdue_locked'));
    for (const field of ['shift_code_snapshot', 'shift_name_snapshot', 'break_minutes_snapshot', 'updated_at',
      'latitude', 'longitude', 'attendance_radius_m', 'wifi_public_ipv4', 'wifi_verification_enabled']) {
      expect(context).toContain(field);
    }
    expect(sql).toContain('challenge.context_digest is distinct from');
  });

  it('distinguishes invocation errors from durable challenge decisions', () => {
    const submit = sql.slice(sql.indexOf('create function public.attendance_submit'),
      sql.indexOf('create function public.attendance_read_requests'));
    const markers = [
      'Invalid attendance request', 'IDEMPOTENCY_CONFLICT', "req.outcome <> 'PENDING'",
      'not existing_request and p_nonce_digest is null',
      'challenge.id is null or challenge.consumed_at is not null',
      'coalesce(p_nonce_digest, sha256(p_nonce))', 'now_at >= challenge.expires_at',
      'if challenge.id is not null and challenge.consumed_at is null',
    ];
    const offsets = markers.map((marker) => submit.indexOf(marker));
    expect(offsets[0]).toBeGreaterThan(-1);
    expect(offsets).toEqual([...offsets].sort((left, right) => left - right));
    expect(new Set(offsets).size).toBe(markers.length);
  });

  it('adds only self request visibility for managers outside current branch scope', () => {
    const list = sql.slice(sql.indexOf('create function public.attendance_read_requests'),
      sql.indexOf('create function public.attendance_read_session_audit'));
    expect(list).toContain("r.actor_uid = auth.uid() and (public.has_role('EMPLOYEE') or public.has_role('MANAGER'))");
    expect(list).toContain('r.branch_id is not null and public.phase3_can_manage_branch(r.branch_id)');
    expect(list).not.toMatch(/nonce_digest|actor_uid uuid|verification_results|decision_policy_version/);
    expect(sql).toContain("employee_id = auth.uid() and public.has_role('EMPLOYEE')");
  });
});


describe('Phase 4A database harness contracts', () => {
  const runner = readFileSync('tests/sql/phase4a.concurrency.mjs', 'utf8');
  const fixture = readFileSync('tests/sql/phase4a.local.sql', 'utf8');
  const target = readFileSync('tests/sql/phase4a.target.sql', 'utf8');
  const live = readFileSync('scripts/run-phase4a-live-test.mjs', 'utf8');

  it('passes the ordering to fixture setup and requires both overdue deadlines', () => {
    expect(runner).toContain('const f = await prepare(kind, attendanceFirst)');
    expect(runner).toContain("typeof attendanceFirst, 'boolean'");
    expect(runner).toContain("attendanceFirst ? '2 minutes' : '8 seconds'");
  });

  it('shares the owner-confirmed guard across both native harnesses', () => {
    expect(fixture).toContain('phase4a.target.sql');
    expect(runner).toContain('phase4a.target.sql');
    expect(target).toContain(":'phase4a_database' = current_database()");
    expect(target).toContain("inet_client_addr() = '127.0.0.1'::inet");
    expect(target).toContain('raise exception');
    expect(target).not.toContain('quit');
  });

  it('checks actual blocking before commit and checks both challenge outcomes', () => {
    expect(runner.indexOf('pg_blocking_pids')).toBeGreaterThan(0);
    expect(runner.indexOf('pg_blocking_pids')).toBeLessThan(runner.indexOf("await a.run('commit;')"));
    expect(runner).toContain('assert.deepEqual(final.requests[f.secondary.request]');
    expect(runner).toContain("assert.deepEqual(JSON.parse(next), response)");
  });

  it('limits the live runner to an exact target and an explicit environment allowlist', () => {
    expect(live).toContain("url !== origin && url !== origin + '/'");
    expect(live).toContain("claims?.role !== 'anon'");
    expect(live).toContain('[...childNames]');
    expect(live).not.toContain('Object.entries(process.env)');
    expect(live).toContain("statSync(resolve(root, path)");
    expect(live.indexOf('signInWithPassword')).toBeLessThan(live.indexOf('const run = spawnSync'));
    expect(live).toContain('report.numPassedTests !== report.numTotalTests');
    expect(live).toContain('report.numPendingTests !== 0 || report.numTodoTests !== 0');
  });
});
