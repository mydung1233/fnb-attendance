import { readFileSync, readdirSync } from 'node:fs';

const migrationDir = 'supabase/migrations';
const phase4a = readFileSync(migrationDir + '/202612040001_phase4a_attendance.sql', 'utf8');
const cutoverFile = '202612050001_phase4b_disabled_attendance_boundary.sql';
const cutover = readFileSync('docs/archive/phase4b4b/' + cutoverFile, 'utf8');
const factors = ['GPS', 'PUBLIC_IPV4', 'FACE_1_TO_1', 'LIVENESS'] as const;
type Factor = typeof factors[number];

describe('Phase 4C A0 source assertions (no database execution)', () => {
  it('keeps activation and verifier constraints hard-disabled', () => {
    expect(cutover).toMatch(/activation_enabled boolean not null default false/);
    expect(cutover).toMatch(/constraint attendance_activation_hard_disabled check \(not activation_enabled\)/);
    expect(cutover).toMatch(/add column enabled boolean not null default false/);
    expect(cutover).toMatch(/constraint attendance_verifier_hard_disabled check \(not enabled\)/);
    expect(cutover).not.toMatch(/\b(?:activation_enabled|enabled)\s*=\s*true\b/i);
  });

  it('preserves V1 nonce history and requires an explicit V2 nonce-free challenge', () => {
    expect(cutover).toMatch(/add column protocol_version smallint not null default 1/);
    expect(cutover).toMatch(/protocol_version = 1 and nonce_digest is not null and octet_length\(nonce_digest\) = 32/);
    expect(cutover).toMatch(/protocol_version = 2 and nonce_digest is null/);
    expect(cutover).toMatch(/alter column protocol_version drop default/);
    expect(cutover).toMatch(/old\.consumed_at is null and new\.consumed_at is not null/);
    expect(cutover).toMatch(/new\.policy_version, new\.protocol_version, new\.nonce_digest/);
  });

  it('distinguishes the historical submit grant from the post-cutover boundary', () => {
    expect(phase4a).toMatch(/grant execute on function public\.attendance_submit[^;]+to service_role;/i);
    expect(cutover).toMatch(/revoke all on function public\.attendance_submit[^;]+from public, anon, authenticated, service_role;/i);
    expect(cutover).toMatch(/drop function public\.attendance_submit\(uuid, uuid, uuid, text, bytea, bytea\) restrict;/i);
    expect(cutover).toMatch(/revoke all on function public\.attendance_close_overdue\(uuid\)\s+from public, anon, authenticated, service_role;/i);
    expect(cutover).toMatch(/revoke all on function public\.attendance_close_overdue\(uuid\) from authenticator;/i);
  });

  it('preserves authenticated and scoped historical reads with sanitized projections', () => {
    const requests = phase4a.match(/create function public\.attendance_read_requests\b[\s\S]*?\$\$;/)?.[0] ?? '';
    const audit = phase4a.match(/create function public\.attendance_read_session_audit\b[\s\S]*?\$\$;/)?.[0] ?? '';
    expect(requests).toMatch(/returns table \(schedule_id uuid, branch_id uuid, action text, received_at timestamptz,\s*decided_at timestamptz, outcome text, reason_code text\)/);
    expect(requests).toMatch(/where auth\.uid\(\) is not null and r\.outcome <> 'PENDING'/);
    expect(requests).toMatch(/r\.actor_uid = auth\.uid\(\) and \(public\.has_role\('EMPLOYEE'\) or public\.has_role\('MANAGER'\)\)/);
    expect(requests).toMatch(/or public\.phase3_is_admin\(\)\s+or \(r\.branch_id is not null and public\.phase3_can_manage_branch\(r\.branch_id\)\)/);
    expect(audit).toMatch(/returns table \(schedule_id uuid, event_type text, occurred_at timestamptz\)/);
    expect(audit).toMatch(/where auth\.uid\(\) is not null and audit\.schedule_id = p_schedule_id/);
    expect(audit).toMatch(/public\.phase3_can_manage_branch\(session\.branch_id\)\s+or \(session\.employee_id = auth\.uid\(\) and public\.has_role\('EMPLOYEE'\)\)/);
    expect(phase4a).toMatch(/grant select on public\.attendance_sessions to authenticated;/);
    expect(phase4a).toMatch(/create policy attendance_session_read[\s\S]*?branch_id\)[\s\S]*?employee_id = auth\.uid\(\)/);
    expect(phase4a).toMatch(/grant execute on function public\.attendance_read_requests[^;]+attendance_read_session_audit[^;]+to authenticated;/);
    for (const name of ['attendance_read_requests', 'attendance_read_session_audit']) {
      expect(cutover).toMatch(new RegExp("'authenticated', 'public\\." + name + "\\([^']+\\)', 'EXECUTE'"));
    }
    expect(cutover).not.toMatch(/\b(?:drop function|revoke all on function)\s+public\.attendance_read_/i);
  });

  it('retains the exact four factor vocabulary and the historical four-factor decision guard', () => {
    const allowed = phase4a.match(/factor text not null check \(factor in \(([^)]+)\)\)/)?.[1];
    expect(allowed?.match(/[A-Z_0-9]+/g)).toEqual(factors);
    expect(phase4a).toMatch(/primary key \(challenge_id, factor\)/);
    expect(phase4a).toMatch(/if valid_factors <> 4 then denial := 'VERIFICATION_REQUIRED'/);
  });

  it('allows only biometric enrollment and scoped template verification after the cutover', () => {
    const migrationFiles = readdirSync(migrationDir).filter((name) => name.endsWith('.sql')).sort();
    const foundation = '202612050002_phase4_face_enrollment_foundation.sql';
    const templateRead = '202612060001_phase4_face_verification_template_read.sql';
    expect(migrationFiles).not.toContain(cutoverFile);
    expect(migrationFiles.slice(migrationFiles.indexOf(foundation))).toEqual([
      foundation, templateRead, '202612070001_phase45_private_attendance_transaction.sql',
      '202612070002_phase5_employee_requests.sql',
      '202612070003_phase4_limited_assurance_mvp.sql',
      '202612070004_phase5_shift_workflow.sql',
      '202612070005_phase5_request_forms.sql',
      '202612080001_weekly_cell_assignments.sql',
      '202612080002_departments.sql',
      '202612090001_supplemental_attendance.sql',
      '202612090002_supplemental_schedule_resolution.sql',
      '202612090003_shift_notifications.sql',
      '202612090004_checkout_reminders.sql',
      '202612090005_administrative_attendance.sql',
      '202612090006_monthly_timesheet_closing.sql',
      '202612090007_internal_newsfeed.sql',
      '202612100001_same_department_shift_requests.sql',
      '202612100002_attendance_result_evidence.sql',
      '202612110001_group2_account_and_scheduling_hardening.sql',
      '202612150001_phase4_optional_wifi_ip_attendance.sql',
      '202612150002_phase4_practical_gps_policy.sql',
      '202612220003_attendance_credit.sql',
      '202612220004_shift_availability.sql',
      '202612220005_availability_registration_period.sql',
      '202612220006_face_enrollment_duplicate_guard.sql',
      '202612220007_face_enrollment_admin_review.sql',
      '202612220008_attendance_settings.sql',
    ]);
    const verification = readFileSync(migrationDir + '/' + templateRead, 'utf8').replace(/^--.*$/gm, '');
    expect(verification).not.toMatch(/\b(?:\w+\.)?attendance_\w+|\b(?:insert into|update|delete from|grant select)\b/i);
    expect(verification).toContain("where enrollment.employee_id = p_actor and employee.is_active");
    expect(verification).toContain("profile.role in ('EMPLOYEE', 'MANAGER')");
    expect(verification).toMatch(/grant execute on function biometric_private\.read_verification_template\(uuid\) to face_enrollment_executor/);
    const enrollment = readFileSync(migrationDir + '/' + foundation, 'utf8');
    expect(enrollment.replace(/^--.*$/gm, '')).not.toMatch(/\b(?:\w+\.)?attendance_\w+/i);
    expect(enrollment).toMatch(/employee_id uuid primary key references public\.employees\(user_id\) on delete cascade/);
    expect(enrollment).toMatch(/enable row level security/);
    expect(enrollment).toMatch(/revoke all on table biometric_private\.face_enrollments from public, anon, authenticated, service_role/);
    expect(enrollment.match(/\bgrant\b[^;]+;/gi)).toEqual([
      expect.stringMatching(/^grant execute on function public\.my_face_enrollment_status\(\), public\.delete_my_face_enrollment\(\)\s+to authenticated;$/),
      'grant usage on schema biometric_private to face_enrollment_executor;',
      expect.stringMatching(/^grant execute on function biometric_private\.enrollment_state\(uuid\),\s+biometric_private\.insert_enrollment\(uuid, bigint, real\[\], text\) to face_enrollment_executor;$/),
    ]);
    expect(enrollment).toContain('where enrollment.employee_id = auth.uid()');
    expect(enrollment).toContain('actor uuid := auth.uid()');
    expect(enrollment).toContain('where enrollment.employee_id = actor');
    expect(enrollment).toContain('if v_revision is distinct from p_revision');
    expect(enrollment).not.toMatch(/update biometric_private\.face_enrollments/i);
    const routines = Array.from(
      cutover.matchAll(/\bcreate\s+(?:or\s+replace\s+)?(?:function|procedure)\s+([\w.]+)/gi),
      ([, name]) => name,
    );
    expect(routines).toEqual([
      'private.attendance_version_context_row',
      'private.attendance_protect_challenge',
      'private.attendance_advance_policy_epoch',
    ]);
    expect(cutover).not.toMatch(/\bgrant\s+(?:execute|insert|update|delete|all)\b/i);
    expect(cutover).not.toMatch(/\b(?:insert into|update|delete from)\s+private\.attendance_(?:verification_results|provider_transactions|trusted_verifiers|challenges)\b/i);
  });
});

// Specification oracles only. These do not exercise PostgreSQL, authentication,
// invocation authenticity, digest generation, locks, or transaction atomicity.
type Operation =
  | 'history' | 'replay' | 'issue' | 'reserve' | 'createProvider' | 'bind' | 'intake'
  | 'finalize' | 'cancelProvider' | 'cleanupProvider' | 'privacyDelete' | 'reconcile';

function capability(operation: Operation, active: boolean, separateAuthorization: boolean) {
  if (operation === 'history' || operation === 'replay') return 'read-only';
  if (operation === 'cancelProvider' || operation === 'cleanupProvider') {
    return separateAuthorization ? 'provider-only' : 'denied';
  }
  if (operation === 'privacyDelete') return separateAuthorization ? 'privacy-only' : 'denied';
  if (operation === 'reconcile') return separateAuthorization ? 'overdue-only' : 'denied';
  return active ? 'operational' : 'denied';
}

const noWrites = { mutation: 'none', consume: false, claim: false, receipt: false } as const;

type Attempt = {
  key: string;
  challenge: string;
  expiresAt: number;
  state: 'pending' | 'terminal' | 'retired';
};

function issue(active: boolean, eligible: boolean, now: number, attempt?: Attempt) {
  if (attempt?.state === 'terminal') return { ...noWrites, result: 'replay' };
  if (!active) return { ...noWrites, result: 'disabled' };
  if (attempt?.state === 'retired') return { ...noWrites, result: 'retired' };
  if (attempt && now >= attempt.expiresAt) return { ...noWrites, result: 'expired' };
  if (!eligible) return { ...noWrites, result: attempt ? 'context-drift' : 'ineligible' };
  if (attempt) return { ...noWrites, result: 'reused', attempt };
  return { ...noWrites, result: 'pending', mutation: 'request-and-challenge' };
}

type Invocation = { authority: boolean; bound: boolean; issuedAt: number; expiresAt: number };
type DecisionInput = {
  attempt: Attempt;
  authorized: boolean;
  matchesIntent: boolean;
  active: boolean;
  invocation?: Invocation;
  t0: number;
  t1: number;
  passesAtT0: readonly Factor[];
  passesAtT1: readonly Factor[];
  independentReasonAtT0?: string;
  independentReasonAtT1?: string;
};

function finalize(input: DecisionInput) {
  const { attempt, invocation, t0, t1 } = input;
  if (!input.authorized || !input.matchesIntent) return { ...noWrites, result: 'unavailable' };
  if (attempt.state === 'terminal') return { ...noWrites, result: 'replay' };
  if (!input.active) return { ...noWrites, result: 'disabled' };
  if (attempt.state === 'retired') return { ...noWrites, result: 'retired' };
  if (!invocation?.authority || !invocation.bound || t0 < invocation.issuedAt || t0 >= invocation.expiresAt) {
    return { ...noWrites, result: 'invocation-unavailable' };
  }

  const evaluate = (time: number, passes: readonly Factor[], reason?: string) => {
    if (time >= attempt.expiresAt) return 'expired';
    if (reason) return reason;
    return factors.every((factor) => passes.includes(factor)) ? 'accepted' : 'pending';
  };
  const result = evaluate(t0, input.passesAtT0, input.independentReasonAtT0);
  if (result === 'pending') return { ...noWrites, result, expiresAt: attempt.expiresAt };
  if (t1 < t0 || t1 >= invocation.expiresAt
    || result !== evaluate(t1, input.passesAtT1, input.independentReasonAtT1)) {
    return { ...noWrites, result: 'abort' };
  }
  return {
    result, mutation: result === 'accepted' ? 'receipt-session-audit' : 'rejection-receipt',
    consume: true, claim: true, receipt: true,
  };
}

type Alias = { namespace: string; keyVersion: number; digest: string; record: string; retired: boolean };

function resolveClaim(
  namespace: string,
  requiredVersions: readonly number[],
  callerAliases: ReadonlyMap<number, string>,
  registry: readonly Alias[],
) {
  if (!requiredVersions.every((version) => callerAliases.has(version))) return 'key-unavailable';
  const matches = registry.filter((entry) => entry.namespace === namespace
    && requiredVersions.includes(entry.keyVersion) && callerAliases.get(entry.keyVersion) === entry.digest);
  if (new Set(matches.map((entry) => entry.record)).size > 1) return 'alias-conflict';
  if (matches.some((entry) => entry.retired)) return 'retired';
  return matches.length ? 'existing' : 'available';
}

describe('Phase 4C A0 specification models (no runtime or transaction proof)', () => {
  const unchanged = { mutation: 'none', consume: false, claim: false, receipt: false };
  it.each<{ operation: Operation; separatelyAuthorized: boolean; expected: string }>([
    { operation: 'history', separatelyAuthorized: false, expected: 'read-only' },
    { operation: 'replay', separatelyAuthorized: false, expected: 'read-only' },
    { operation: 'issue', separatelyAuthorized: true, expected: 'denied' },
    { operation: 'reserve', separatelyAuthorized: true, expected: 'denied' },
    { operation: 'createProvider', separatelyAuthorized: true, expected: 'denied' },
    { operation: 'bind', separatelyAuthorized: true, expected: 'denied' },
    { operation: 'intake', separatelyAuthorized: true, expected: 'denied' },
    { operation: 'finalize', separatelyAuthorized: true, expected: 'denied' },
    { operation: 'cancelProvider', separatelyAuthorized: true, expected: 'provider-only' },
    { operation: 'cleanupProvider', separatelyAuthorized: false, expected: 'denied' },
    { operation: 'cleanupProvider', separatelyAuthorized: true, expected: 'provider-only' },
    { operation: 'privacyDelete', separatelyAuthorized: true, expected: 'privacy-only' },
    { operation: 'reconcile', separatelyAuthorized: false, expected: 'denied' },
    { operation: 'reconcile', separatelyAuthorized: true, expected: 'overdue-only' },
  ])('separates disabled $operation with independent grant=$separatelyAuthorized', ({
    operation, separatelyAuthorized, expected,
  }) => {
    expect(capability(operation, false, separatelyAuthorized)).toBe(expected);
  });

  const pending = { key: 'key', challenge: 'challenge', expiresAt: 180, state: 'pending' } as const;

  it.each([
    { name: 'disabled', active: false, eligible: true, now: 1, attempt: undefined, result: 'disabled' },
    { name: 'ineligible', active: true, eligible: false, now: 1, attempt: undefined, result: 'ineligible' },
    { name: 'expired duplicate at equality', active: true, eligible: true, now: 180, attempt: pending, result: 'expired' },
    { name: 'drifted duplicate', active: true, eligible: false, now: 179, attempt: pending, result: 'context-drift' },
    { name: 'retired key', active: true, eligible: true, now: 2, attempt: { ...pending, state: 'retired' } as const, result: 'retired' },
  ])('leaves $name issuance untouched', ({ active, eligible, now, attempt, result }) => {
    expect(issue(active, eligible, now, attempt)).toEqual({ ...unchanged, result });
  });

  it('creates a request and challenge together and preserves the original duplicate binding', () => {
    expect(issue(true, true, 1)).toMatchObject({ result: 'pending', mutation: 'request-and-challenge' });
    expect(issue(true, true, 179, pending)).toEqual({ ...unchanged, result: 'reused', attempt: pending });
  });

  const invocation = { authority: true, bound: true, issuedAt: 1, expiresAt: 10 };
  const valid: DecisionInput = {
    attempt: pending, authorized: true, matchesIntent: true, active: true, invocation,
    t0: 5, t1: 6, passesAtT0: factors, passesAtT1: factors,
  };
  const withoutIp = factors.filter((factor) => factor !== 'PUBLIC_IPV4');
  const rejection = { independentReasonAtT0: 'context-drift', independentReasonAtT1: 'context-drift' };

  it.each<{ name: string; override: Partial<DecisionInput>; result: string }>([
    { name: 'IP PASS without authority', override: { invocation: { ...invocation, authority: false } }, result: 'invocation-unavailable' },
    { name: 'misbound invocation with a negative reason', override: { ...rejection, invocation: { ...invocation, bound: false } }, result: 'invocation-unavailable' },
    { name: 'all four factors', override: {}, result: 'accepted' },
    { name: 'independent terminal denial with IP unavailable', override: { ...rejection, passesAtT0: withoutIp, passesAtT1: withoutIp }, result: 'context-drift' },
    { name: 'recoverable IP failure', override: { passesAtT0: withoutIp }, result: 'pending' },
    { name: 'factor expiry at the fence', override: { passesAtT1: withoutIp }, result: 'abort' },
    { name: 'exclusive lease expiry at the rejection fence', override: { ...rejection, t1: invocation.expiresAt }, result: 'abort' },
    { name: 'challenge expires as a provisional rejection writes', override: { ...rejection, attempt: { ...pending, expiresAt: 6 } }, result: 'abort' },
    { name: 'terminal replay while disabled without invocation', override: { active: false, invocation: undefined, attempt: { ...pending, state: 'terminal' }, passesAtT0: [], passesAtT1: [] }, result: 'replay' },
    { name: 'mismatched terminal replay', override: { matchesIntent: false, attempt: { ...pending, state: 'terminal' } }, result: 'unavailable' },
  ])('models $name', ({ override, result }) => {
    const decision = finalize({ ...valid, ...override });
    if (result === 'accepted' || result === 'context-drift') {
      expect(decision).toEqual({
        result, consume: true, claim: true, receipt: true,
        mutation: result === 'accepted' ? 'receipt-session-audit' : 'rejection-receipt',
      });
    } else if (result === 'pending') {
      expect(decision).toEqual({ ...unchanged, result, expiresAt: pending.expiresAt });
    } else {
      expect(decision).toEqual({ ...unchanged, result });
    }
  });

  it.each(factors)('leaves a missing %s factor pending without extending expiry', (missing) => {
    const passesAtT0 = factors.filter((factor) => factor !== missing);
    expect(finalize({ ...valid, passesAtT0 })).toEqual({
      ...unchanged, result: 'pending', expiresAt: pending.expiresAt,
    });
  });

  const oldAlias = { namespace: 'actor-a', keyVersion: 1, digest: 'old', record: 'original', retired: false };
  const newAlias = { ...oldAlias, keyVersion: 2, digest: 'new' };

  it.each([
    { name: 'existing old-version claim during rotation', namespace: 'actor-a', aliases: [[1, 'old'], [2, 'new']], registry: [oldAlias], result: 'existing' },
    { name: 'two aliases for the same record', namespace: 'actor-a', aliases: [[1, 'old'], [2, 'new']], registry: [oldAlias, newAlias], result: 'existing' },
    { name: 'conflicting cross-version records', namespace: 'actor-a', aliases: [[1, 'old'], [2, 'new']], registry: [oldAlias, { ...newAlias, record: 'duplicate' }], result: 'alias-conflict' },
    { name: 'retired old-version key', namespace: 'actor-a', aliases: [[1, 'old'], [2, 'new']], registry: [{ ...oldAlias, retired: true }], result: 'retired' },
    { name: 'same key in another actor namespace', namespace: 'actor-b', aliases: [[1, 'old'], [2, 'new']], registry: [oldAlias], result: 'available' },
    { name: 'required old key lost before lookup', namespace: 'actor-a', aliases: [[2, 'new']], registry: [oldAlias], result: 'key-unavailable' },
  ])('resolves $name without relying on alias uniqueness alone', ({ namespace, aliases, registry, result }) => {
    const lookup = new Map(aliases.map(([version, digest]) => [Number(version), String(digest)]));
    expect(resolveClaim(namespace, [1, 2], lookup, registry)).toBe(result);
  });
});
