import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const enabled = process.env.RUN_SUPABASE_PHASE2_TESTS === '1';
const describeLive = enabled ? describe : describe.skip;
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? '';
const id = (name: string) => process.env[name] ?? '';
type DirectoryRow = { user_id: string };

async function signedIn(email: string, password: string): Promise<SupabaseClient> {
  const client = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Sign-in failed for ${email} (${error.status ?? 'unknown'}).`);
  return client;
}

describeLive('Phase 2 live branch isolation and RBAC', () => {
  let admin: SupabaseClient;
  let managerA: SupabaseClient;
  let managerB: SupabaseClient;
  let employeeA: SupabaseClient;
  let employeeB: SupabaseClient;

  beforeAll(async () => {
    if (!url || !key) throw new Error('Public Supabase URL/key are required.');
    [admin, managerA, employeeA, managerB, employeeB] = await Promise.all([
      signedIn(process.env.PHASE2_ADMIN_EMAIL!, process.env.PHASE2_ADMIN_PASSWORD!),
      signedIn(process.env.PHASE2_MANAGER_A_EMAIL!, process.env.PHASE2_MANAGER_A_PASSWORD!),
      signedIn(process.env.PHASE2_EMPLOYEE_A_EMAIL!, process.env.PHASE2_EMPLOYEE_A_PASSWORD!),
      signedIn(process.env.PHASE2_MANAGER_B_EMAIL!, process.env.PHASE2_MANAGER_B_PASSWORD!),
      signedIn(process.env.PHASE2_EMPLOYEE_B_EMAIL!, process.env.PHASE2_EMPLOYEE_B_PASSWORD!),
    ]);
  });

  test('all fixture sessions resolve to their expected database roles', async () => {
    for (const [client, expectedRole] of [[admin, 'ADMIN'], [managerA, 'MANAGER'], [managerB, 'MANAGER'], [employeeA, 'EMPLOYEE'], [employeeB, 'EMPLOYEE']] as const) {
      const user = (await client.auth.getUser()).data.user;
      const { data, error } = await client.from('profiles').select('id,role').eq('id', user?.id ?? '').single();
      expect(error).toBeNull();
      expect(data?.role).toBe(expectedRole);
    }
  });

  test('managers see only their own branch through the protected directory RPC', async () => {
    const [{ data: rowsA, error: errorA }, { data: rowsB, error: errorB }] = await Promise.all([
      managerA.rpc('list_employee_directory', { branch_filter: id('PHASE2_BRANCH_A_ID') }),
      managerB.rpc('list_employee_directory', { branch_filter: id('PHASE2_BRANCH_B_ID') }),
    ]);
    expect(errorA).toBeNull(); expect(errorB).toBeNull();
    expect((rowsA as DirectoryRow[] ?? []).map((row: DirectoryRow) => row.user_id)).toEqual(expect.arrayContaining([id('PHASE2_EMPLOYEE_A_UID')]));
    expect((rowsA as DirectoryRow[] ?? []).map((row: DirectoryRow) => row.user_id)).not.toContain(id('PHASE2_EMPLOYEE_B_UID'));
    expect((rowsB as DirectoryRow[] ?? []).map((row: DirectoryRow) => row.user_id)).toEqual(expect.arrayContaining([id('PHASE2_EMPLOYEE_B_UID')]));
    expect((rowsB as DirectoryRow[] ?? []).map((row: DirectoryRow) => row.user_id)).not.toContain(id('PHASE2_EMPLOYEE_A_UID'));
  });

  test('employees can read their own row but not the other branch', async () => {
    const [{ data: ownA, error: ownErrorA }, { data: crossA }, { data: branchB }] = await Promise.all([
      employeeA.rpc('list_employee_directory', { user_filter: id('PHASE2_EMPLOYEE_A_UID') }),
      employeeA.rpc('list_employee_directory', { user_filter: id('PHASE2_EMPLOYEE_B_UID') }),
      employeeA.from('branches').select('id').eq('id', id('PHASE2_BRANCH_B_ID')),
    ]);
    expect(ownErrorA).toBeNull();
    expect((ownA as DirectoryRow[] ?? []).map((row: DirectoryRow) => row.user_id)).toContain(id('PHASE2_EMPLOYEE_A_UID'));
    expect(crossA ?? []).toHaveLength(0);
    expect(branchB ?? []).toHaveLength(0);
  });

  test('non-admin mutation attempts are rejected without changing role or assignment', async () => {
    const managerUser = (await managerA.auth.getUser()).data.user;
    const attemptedTransfer = await employeeA.rpc('admin_assign_user_to_branch', {
      requested_user_id: id('PHASE2_EMPLOYEE_A_UID'),
      requested_branch_id: id('PHASE2_BRANCH_B_ID'),
    });
    expect(attemptedTransfer.error).toBeTruthy();

    const attemptedPromotion = await managerA.from('profiles')
      .update({ role: 'ADMIN' })
      .eq('id', managerUser?.id ?? '')
      .select('id,role');
    expect(Boolean(attemptedPromotion.error) || attemptedPromotion.data?.length === 0).toBe(true);

    const verifiedRole = await admin.from('profiles').select('role').eq('id', id('PHASE2_MANAGER_A_UID')).single();
    expect(verifiedRole.error).toBeNull();
    expect(verifiedRole.data?.role).toBe('MANAGER');
    const verifiedAssignment = await admin.from('branch_assignments')
      .select('branch_id')
      .eq('user_id', id('PHASE2_EMPLOYEE_A_UID'))
      .is('ended_at', null)
      .single();
    expect(verifiedAssignment.error).toBeNull();
    expect(verifiedAssignment.data?.branch_id).toBe(id('PHASE2_BRANCH_A_ID'));
  });

  test('anon, managers, and employees cannot invoke the admin Edge Function', async () => {
    const anonymous = createClient(url, key, { auth: { persistSession: false } });
    const marker = Date.now().toString(36);
    const payload = (suffix: string) => ({
      email: `phase2-${marker}-${suffix}@invalid.example`,
      password: 'This-is-a-test-password-123!',
      fullName: `Unauthorized Phase 2 ${suffix}`,
      employeeCode: `DENY-${marker}-${suffix}`,
      role: 'EMPLOYEE',
      employmentType: 'FULL_TIME',
      startDate: '2026-12-01',
      branchId: id('PHASE2_BRANCH_A_ID'),
    });
    for (const [client, suffix] of [[anonymous, 'anon'], [managerA, 'manager'], [employeeA, 'employee']] as const) {
      const { data, error } = await client.functions.invoke('admin-create-employee', { body: payload(suffix) });
      expect(error).toBeTruthy();
      expect(data).toBeNull();
      const status = (error as { status?: number; context?: { status?: number } })?.context?.status ?? (error as { status?: number })?.status;
      expect([401, 403]).toContain(status);
    }
  });

  test('concurrent admin transfers leave exactly one current assignment', async () => {
    const target = id('PHASE2_EMPLOYEE_A_UID');
    const [first, second] = await Promise.all([
      admin.rpc('admin_assign_user_to_branch', { requested_user_id: target, requested_branch_id: id('PHASE2_BRANCH_B_ID') }),
      admin.rpc('admin_assign_user_to_branch', { requested_user_id: target, requested_branch_id: id('PHASE2_BRANCH_A_ID') }),
    ]);
    expect(first.error).toBeNull(); expect(second.error).toBeNull();
    const { data, error } = await admin.from('branch_assignments').select('id,branch_id,ended_at').eq('user_id', target);
    expect(error).toBeNull();
    expect((data ?? []).filter((row) => row.ended_at === null)).toHaveLength(1);
    const restore = await admin.rpc('admin_assign_user_to_branch', { requested_user_id: target, requested_branch_id: id('PHASE2_BRANCH_A_ID') });
    expect(restore.error).toBeNull();
    const { data: restored, error: restoreReadError } = await admin.from('branch_assignments')
      .select('branch_id,ended_at')
      .eq('user_id', target)
      .is('ended_at', null)
      .single();
    expect(restoreReadError).toBeNull();
    expect(restored?.branch_id).toBe(id('PHASE2_BRANCH_A_ID'));

    const { data: history, error: historyError } = await admin.from('branch_assignments')
      .select('branch_id,ended_at')
      .eq('user_id', target)
      .not('ended_at', 'is', null);
    expect(historyError).toBeNull();
    expect((history ?? []).length).toBeGreaterThanOrEqual(1);
  });

  afterAll(async () => { await Promise.all([admin?.auth.signOut(), managerA?.auth.signOut(), managerB?.auth.signOut(), employeeA?.auth.signOut(), employeeB?.auth.signOut()]); });
});
