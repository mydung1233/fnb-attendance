import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const testLive = process.env.PHASE4A_RUN_LIVE === 'YES' && process.env.PHASE4A_LIVE_RUNNER === 'YES' ? describe : describe.skip;
const target = 'bxsnyhzcewnzkpcvumlo';
const env = (name: string) => process.env[name] ?? '';
const fixture = (name: string) => env('PHASE4A_' + name);
const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };

testLive('Phase 4A read-only live ACL checks', () => {
  const clients = new Map<string, SupabaseClient>();
  const url = env('EXPO_PUBLIC_SUPABASE_URL');
  const key = env('EXPO_PUBLIC_SUPABASE_KEY');

  beforeAll(async () => {
    expect(new URL(url).origin).toBe('https://' + target + '.supabase.co');
    const isPublishable = /^sb_publishable_[\w-]+$/.test(key);
    if (!isPublishable) {
      const claims = JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString());
      expect(claims).toMatchObject({ role: 'anon', ref: target });
    }
    clients.set('ANON', createClient(url, key, clientOptions));
    for (const role of ['ADMIN', 'MANAGER', 'EMPLOYEE']) {
      const client = createClient(url, key, clientOptions);
      const { data, error } = await client.auth.signInWithPassword({
        email: fixture(role + '_EMAIL'), password: fixture(role + '_PASSWORD'),
      });
      if (error || !data.user || data.user.id !== fixture(role + '_UID')) {
        throw new Error('Unexpected fixture identity for ' + role);
      }
      const profile = await client.from('profiles').select('role').eq('id', data.user.id).single();
      expect(profile.data?.role).toBe(role);
      clients.set(role, client);
    }
  });

  it.each(['ANON', 'ADMIN', 'MANAGER', 'EMPLOYEE'])('denies internal RPCs and private data for %s', async (role) => {
    const client = clients.get(role)!;
    // Random IDs and invalid arguments keep these calls non-mutating even on an ACL regression.
    const results = await Promise.all([
      client.rpc('attendance_submit', {
        p_actor_uid: randomUUID(), p_idempotency_key: randomUUID(), p_schedule_id: randomUUID(),
        p_action: 'INVALID',
      }),
      client.rpc('attendance_close_overdue', { p_employee_id: null }),
    ]);
    for (const result of results) expect(result.error?.code).toBe('42501');

    const privateRead = await client.schema('private').from('attendance_challenges').select('nonce_digest').limit(1);
    expect(privateRead.error?.code).toBe('PGRST106');
  });

  it('denies anonymous reads and returns the same empty audit for inaccessible and unknown schedules', async () => {
    const anon = clients.get('ANON')!;
    expect((await anon.from('attendance_sessions').select('schedule_id').limit(1)).error?.code).toBe('42501');
    const employee = clients.get('EMPLOYEE')!;
    const foreignSchedule = fixture('FOREIGN_ATTENDANCE_SCHEDULE_ID');
    if (!foreignSchedule) throw new Error('A DBA-verified cross-employee fixture ID is required');
    for (const schedule of [foreignSchedule, randomUUID()]) {
      const audit = await employee.rpc('attendance_read_session_audit', { p_schedule_id: schedule });
      expect(audit.error).toBeNull();
      expect(audit.data).toEqual([]);
      const rows = await employee.from('attendance_sessions').select('schedule_id').eq('schedule_id', schedule);
      expect(rows.error).toBeNull();
      expect(rows.data).toEqual([]);
    }
    const adminRows = await clients.get('ADMIN')!.from('attendance_sessions')
      .select('schedule_id').eq('schedule_id', foreignSchedule);
    expect(adminRows.error).toBeNull();
    expect(adminRows.data).toEqual([{ schedule_id: foreignSchedule }]);
  });

  it('keeps manager history scoped to the branch recorded on the session', async () => {
    const manager = clients.get('MANAGER')!;
    const admin = clients.get('ADMIN')!;
    const historical = fixture('MANAGER_HISTORICAL_SCHEDULE_ID');
    const outside = fixture('MANAGER_OUTSIDE_SCHEDULE_ID');
    const branch = fixture('MANAGER_BRANCH_ID');
    if (!historical || !outside || !branch || historical === outside) {
      throw new Error('DBA-verified historical and cross-branch fixtures are required');
    }
    const branchRows = await admin.from('attendance_sessions')
      .select('schedule_id,branch_id').in('schedule_id', [historical, outside]);
    expect(branchRows.error).toBeNull();
    expect(branchRows.data).toHaveLength(2);
    expect(branchRows.data?.find((row) => row.schedule_id === historical)?.branch_id).toBe(branch);
    expect(branchRows.data?.find((row) => row.schedule_id === outside)?.branch_id).not.toBe(branch);

    const scoped = await manager.from('attendance_sessions')
      .select('schedule_id').in('schedule_id', [historical, outside]);
    expect(scoped.error).toBeNull();
    expect(scoped.data).toEqual([{ schedule_id: historical }]);
  });

  it('reads the employee own fixture and exposes only the sanitized ADMIN audit shape', async () => {
    const expected = fixture('EMPLOYEE_OWN_SCHEDULE_ID');
    const employee = clients.get('EMPLOYEE')!;
    const admin = clients.get('ADMIN')!;
    const result = await employee.from('attendance_sessions')
      .select('schedule_id,employee_id').eq('schedule_id', expected);
    expect(result.error).toBeNull();
    expect(result.data).toEqual([{ schedule_id: expected, employee_id: fixture('EMPLOYEE_UID') }]);

    const audit = await admin.rpc('attendance_read_session_audit', { p_schedule_id: expected });
    expect(audit.error).toBeNull();
    expect(audit.data).toEqual(expect.arrayContaining([
      { schedule_id: expected, event_type: 'CHECKED_IN', occurred_at: expect.any(String) },
    ]));
    for (const row of audit.data ?? []) {
      expect(Object.keys(row).sort()).toEqual(['event_type', 'occurred_at', 'schedule_id']);
    }
  });
});
