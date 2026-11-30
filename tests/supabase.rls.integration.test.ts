import { createClient, type SupabaseClient } from '@supabase/supabase-js';

type TestRole = 'ADMIN' | 'MANAGER' | 'EMPLOYEE';
type TestAccount = { role: TestRole; email: string; password: string };
type ProfileRow = { id: string; full_name: string | null; role: TestRole };

const enabled = process.env.RUN_SUPABASE_RLS_TESTS === '1';
const accounts: TestAccount[] = [
  { role: 'ADMIN', email: process.env.RLS_ADMIN_EMAIL ?? '', password: process.env.RLS_ADMIN_PASSWORD ?? '' },
  { role: 'MANAGER', email: process.env.RLS_MANAGER_EMAIL ?? '', password: process.env.RLS_MANAGER_PASSWORD ?? '' },
  { role: 'EMPLOYEE', email: process.env.RLS_EMPLOYEE_EMAIL ?? '', password: process.env.RLS_EMPLOYEE_PASSWORD ?? '' },
];

function requireEnvironment() {
  if (!process.env.EXPO_PUBLIC_SUPABASE_URL || !process.env.EXPO_PUBLIC_SUPABASE_KEY) {
    throw new Error('Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY in the terminal environment.');
  }
  if (accounts.some((account) => !account.email || !account.password)) {
    throw new Error('Set RLS_*_EMAIL and RLS_*_PASSWORD for the three dedicated test accounts.');
  }
}

async function signIn(account: TestAccount): Promise<{ client: SupabaseClient; profile: ProfileRow }> {
  const client = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.EXPO_PUBLIC_SUPABASE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email: account.email, password: account.password });
  if (error || !data.session) throw error ?? new Error(`No session returned for ${account.role}.`);
  const profile = await client.from('profiles').select('id, full_name, role').eq('id', data.session.user.id).single();
  if (profile.error || !profile.data) throw profile.error ?? new Error(`No profile returned for ${account.role}.`);
  expect(profile.data.role).toBe(account.role);
  return { client, profile: profile.data as ProfileRow };
}

if (!enabled) {
  describe.skip('Supabase live RLS/RBAC acceptance', () => {
    test('enable with RUN_SUPABASE_RLS_TESTS=1 and dedicated role credentials', () => undefined);
  });
} else {
  requireEnvironment();
  const clients = new Map<TestRole, { client: SupabaseClient; profile: ProfileRow }>();

  beforeAll(async () => {
    for (const account of accounts) clients.set(account.role, await signIn(account));
  });

  afterAll(async () => {
    for (const { client } of clients.values()) await client.auth.signOut();
  });

  test('each role reads only its own profile, while ADMIN can read test profiles', async () => {
    const admin = clients.get('ADMIN')!;
    const manager = clients.get('MANAGER')!;
    const employee = clients.get('EMPLOYEE')!;
    for (const [role, entry] of clients) {
      const own = await entry.client.from('profiles').select('id, role').eq('id', entry.profile.id).single();
      expect(own.error).toBeNull();
      expect(own.data?.role).toBe(role);
    }
    const adminReadsManager = await admin.client.from('profiles').select('id').eq('id', manager.profile.id).single();
    const adminReadsEmployee = await admin.client.from('profiles').select('id').eq('id', employee.profile.id).single();
    expect(adminReadsManager.data?.id).toBe(manager.profile.id);
    expect(adminReadsEmployee.data?.id).toBe(employee.profile.id);
    for (const role of ['MANAGER', 'EMPLOYEE'] as const) {
      const entry = clients.get(role)!;
      const result = await entry.client.from('profiles').select('id').eq('id', admin.profile.id);
      expect(result.error).toBeNull();
      expect(result.data).toEqual([]);
    }
  });

  test('authenticated users can update only their own full_name, with ADMIN cross-profile full_name access', async () => {
    const manager = clients.get('MANAGER')!;
    const employee = clients.get('EMPLOYEE')!;
    const admin = clients.get('ADMIN')!;
    for (const role of ['MANAGER', 'EMPLOYEE'] as const) {
      const entry = clients.get(role)!;
      const original = entry.profile.full_name;
      try {
        const update = await entry.client.from('profiles').update({ full_name: `${original ?? ''} [test]` }).eq('id', entry.profile.id);
        expect(update.error).toBeNull();
      } finally {
        await entry.client.from('profiles').update({ full_name: original }).eq('id', entry.profile.id);
      }
    }
    const originalEmployeeName = employee.profile.full_name;
    try {
      const update = await admin.client.from('profiles').update({ full_name: `${originalEmployeeName ?? ''} [admin test]` }).eq('id', employee.profile.id);
      expect(update.error).toBeNull();
    } finally {
      await admin.client.from('profiles').update({ full_name: originalEmployeeName }).eq('id', employee.profile.id);
    }
    const beforeManagerCrossUpdate = await admin.client.from('profiles').select('id, full_name, role').eq('id', employee.profile.id).single();
    expect(beforeManagerCrossUpdate.error).toBeNull();
    const managerUpdate = await manager.client.from('profiles').update({ full_name: 'unauthorized [test]' }).eq('id', employee.profile.id).select('id, full_name');
    const beforeEmployeeCrossUpdate = await admin.client.from('profiles').select('id, full_name, role').eq('id', manager.profile.id).single();
    expect(beforeEmployeeCrossUpdate.error).toBeNull();
    const employeeUpdate = await employee.client.from('profiles').update({ full_name: 'unauthorized [test]' }).eq('id', manager.profile.id).select('id, full_name');
    expect(managerUpdate.error).toBeNull();
    expect(managerUpdate.data).toEqual([]);
    expect(employeeUpdate.error).toBeNull();
    expect(employeeUpdate.data).toEqual([]);
    const afterManagerCrossUpdate = await admin.client.from('profiles').select('id, full_name, role').eq('id', employee.profile.id).single();
    const afterEmployeeCrossUpdate = await admin.client.from('profiles').select('id, full_name, role').eq('id', manager.profile.id).single();
    expect(afterManagerCrossUpdate.data).toEqual(beforeManagerCrossUpdate.data);
    expect(afterEmployeeCrossUpdate.data).toEqual(beforeEmployeeCrossUpdate.data);
  });

  test('no role can self-elevate or edit another profile role', async () => {
    const admin = clients.get('ADMIN')!;
    for (const [role, entry] of clients) {
      const result = await entry.client.from('profiles').update({ role: 'ADMIN' }).eq('id', entry.profile.id).select('id, role');
      expect(Boolean(result.error) || result.data?.length === 0).toBe(true);
      const verified = await admin.client.from('profiles').select('id, role').eq('id', entry.profile.id).single();
      expect(verified.data?.role).toBe(role);
    }
    const manager = clients.get('MANAGER')!;
    const employee = clients.get('EMPLOYEE')!;
    const cross = await manager.client.from('profiles').update({ role: 'ADMIN' }).eq('id', employee.profile.id).select('id, role');
    expect(Boolean(cross.error) || cross.data?.length === 0).toBe(true);
    const verifiedEmployee = await admin.client.from('profiles').select('role').eq('id', employee.profile.id).single();
    expect(verifiedEmployee.data?.role).toBe('EMPLOYEE');
  });

  test('unauthenticated access cannot read or update profiles', async () => {
    const anonymous = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.EXPO_PUBLIC_SUPABASE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const target = clients.get('EMPLOYEE')!.profile;
    const before = await clients.get('ADMIN')!.client.from('profiles').select('id, full_name, role').eq('id', target.id).single();
    expect(before.error).toBeNull();
    const read = await anonymous.from('profiles').select('id').eq('id', target.id);
    expect(read.error?.code).toBe('42501');
    expect(read.data).toBeNull();
    const update = await anonymous.from('profiles').update({ full_name: 'unauthorized [test]' }).eq('id', target.id).select('id, full_name');
    expect(update.error?.code).toBe('42501');
    expect(update.data).toBeNull();
    const after = await clients.get('ADMIN')!.client.from('profiles').select('id, full_name, role').eq('id', target.id).single();
    expect(after.error).toBeNull();
    expect(after.data).toEqual(before.data);
  });

  test('each role has a real session and logout clears it', async () => {
    for (const { client } of clients.values()) {
      expect((await client.auth.getSession()).data.session).not.toBeNull();
      const signedOut = await client.auth.signOut();
      expect(signedOut.error).toBeNull();
      expect((await client.auth.getSession()).data.session).toBeNull();
    }
  });
}
