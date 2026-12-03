import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const testLive = process.env.PHASE4A_RUN_LIVE === 'YES' && process.env.PHASE4A_LIVE_RUNNER === 'YES' ? describe : describe.skip;
const target = 'bxsnyhzcewnzkpcvumlo';
const env = (name: string) => process.env[name] ?? '';
const fixture = (name: string) => env('PHASE4A_' + name);
const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };

testLive('Phase 4A live negative-path security', () => {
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

  it('denies anonymous session reads and sanitized read RPCs', async () => {
    const anon = clients.get('ANON')!;
    expect((await anon.from('attendance_sessions').select('schedule_id').limit(1)).error?.code).toBe('42501');
    expect((await anon.rpc('attendance_read_requests')).error?.code).toBe('42501');
    expect((await anon.rpc('attendance_read_session_audit', { p_schedule_id: randomUUID() })).error?.code).toBe('42501');
  });

  it.each(['ADMIN', 'MANAGER', 'EMPLOYEE'])('permits sanitized reads for %s without a fixture schedule', async (role) => {
    const client = clients.get(role)!;
    const unknownSchedule = randomUUID();
    const session = await client.from('attendance_sessions').select('schedule_id').eq('schedule_id', unknownSchedule);
    expect(session.error).toBeNull();
    expect(session.data).toEqual([]);
    const audit = await client.rpc('attendance_read_session_audit', { p_schedule_id: unknownSchedule });
    expect(audit.error).toBeNull();
    expect(audit.data).toEqual([]);
    const requests = await client.rpc('attendance_read_requests', { p_limit: 1 });
    expect(requests.error).toBeNull();
    expect(Array.isArray(requests.data)).toBe(true);
    for (const row of requests.data ?? []) {
      expect(Object.keys(row).sort()).toEqual([
        'action', 'branch_id', 'decided_at', 'outcome', 'reason_code', 'received_at', 'schedule_id',
      ]);
    }
  });
});
