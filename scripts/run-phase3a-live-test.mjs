import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const root = fileURLToPath(new URL('../', import.meta.url));
const projectRef = 'bxsnyhzcewnzkpcvumlo';
const testFile = 'tests/supabase.phase3a.integration.test.ts';
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? '';
const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };

function requireSuccess({ data, error }, action) {
  if (error) throw new Error(`${action} failed (${error.code ?? error.status ?? 'unknown'}).`);
  return data;
}

function jest(environment, ...flags) {
  return execFileSync(process.execPath, [
    'node_modules/jest/bin/jest.js', '--config', 'jest.phase2.integration.config.js',
    '--testMatch=**/tests/supabase.phase3a.integration.test.ts', '--runTestsByPath', testFile, '--runInBand', ...flags,
  ], { cwd: root, env: environment, stdio: flags.length ? 'pipe' : 'inherit', shell: false });
}

function hiddenPassword() {
  const { stdin, stdout } = process;
  if (!stdin.isTTY || !stdin.setRawMode) throw new Error('Use an interactive terminal or an injected PHASE3A_ADMIN_PASSWORD.');
  stdout.write('ADMIN password (hidden) ');
  return new Promise((resolve, reject) => {
    let password = '';
    function onData(chunk) {
      for (const char of String(chunk)) {
        if (['\u0003', '\r', '\n'].includes(char)) {
          stdin.off('data', onData);
          stdin.setRawMode(false);
          stdin.pause();
          stdout.write('\n');
          if (char === '\u0003') reject(new Error('Cancelled.'));
          else resolve(password);
          return;
        }
        if (char === '\b' || char === '\u007f') password = password.slice(0, -1);
        else password += char;
      }
    }
    stdin.setRawMode(true);
    stdin.on('data', onData);
    stdin.resume();
  });
}

function isPublishableKey(value) {
  if (/^sb_publishable_[\w-]+$/.test(value)) return true;
  try {
    const parts = value.split('.');
    if (parts.length !== 3) return false;
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
    return claims.role === 'anon' && claims.ref === projectRef;
  } catch { return false; }
}

async function confirmUserCleanup() {
  if (process.env.PHASE3A_DELETE_TEST_USERS === 'YES') return;
  if (!process.stdin.isTTY) throw new Error('Explicit fixture user cleanup confirmation is required (PHASE3A_DELETE_TEST_USERS=YES).');
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    if (await prompt.question('Type DELETE PHASE3A TEST USERS to authorize cleanup of generated users: ') !== 'DELETE PHASE3A TEST USERS') {
      throw new Error('Fixture user cleanup was not authorized.');
    }
  } finally { prompt.close(); }
}

async function cleanup(service, branches, accounts, marker) {
  const branchIds = branches.map(({ id }) => id);
  const userIds = accounts.map(({ id }) => id);
  if (branchIds.length) {
    const found = requireSuccess(await service.from('branches').select('id,branch_code').in('id', branchIds), 'Verify fixture branch IDs');
    if (found.length !== branches.length || found.some(({ id, branch_code }) =>
      !branches.some((branch) => branch.id === id && branch.code === branch_code))) {
      throw new Error('Fixture branch marker mismatch. Cleanup stopped.');
    }
  }
  for (const { id, email } of accounts) {
    const { user } = requireSuccess(await service.auth.admin.getUserById(id), 'Verify fixture user ID');
    const profile = requireSuccess(await service.from('profiles').select('role').eq('id', id).maybeSingle(), 'Verify fixture user role');
    if (user?.email !== email || profile?.role === 'ADMIN') throw new Error('Fixture user mismatch. Cleanup stopped.');
  }
  if (branchIds.length && userIds.length) {
    const shiftRows = requireSuccess(await service.from('shifts').select('id').in('branch_id', branchIds)
      .like('code', `${marker}-%`), 'Find fixture shifts');
    const shiftIds = shiftRows.map(({ id }) => id);
    if (shiftIds.length) {
      requireSuccess(await service.from('work_schedules').delete().in('branch_id', branchIds)
        .in('employee_id', userIds).in('shift_id', shiftIds), 'Delete fixture schedules');
    }
  }
  if (branchIds.length) {
    requireSuccess(await service.from('shifts').delete().in('branch_id', branchIds)
      .like('code', `${marker}-%`), 'Delete fixture shifts');
  }
  if (userIds.length) {
    if (branchIds.length) requireSuccess(await service.from('branch_assignments').delete()
      .in('user_id', userIds).in('branch_id', branchIds), 'Delete fixture assignments');
    for (const { id } of accounts) requireSuccess(await service.auth.admin.deleteUser(id), 'Delete fixture Auth user');
  }
  if (branchIds.length) requireSuccess(await service.from('branches').delete().in('id', branchIds), 'Delete fixture branches');
}

async function main() {
  const childEnv = {};
  for (const name of ['SystemRoot', 'WINDIR', 'PATH', 'TEMP', 'TMP', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA']) {
    if (process.env[name]) childEnv[name] = process.env[name];
  }
  const discovered = jest(childEnv, '--listTests', '--json');
  const files = JSON.parse(discovered.toString());
  if (files.length !== 1 || !files[0].replaceAll('\\', '/').endsWith('/' + testFile)) {
    throw new Error('Phase 3A integration suite was not discovered.');
  }
  console.log('Phase 3A Jest discovery passed.');
  if (process.argv[2] === '--discover') return;
  if (process.env.PHASE3A_RUN_LIVE !== 'YES') throw new Error('Set PHASE3A_RUN_LIVE=YES after owner approval.');
  if (!new RegExp(`^https://${projectRef}\\.supabase\\.co/?$`).test(url)) throw new Error('Unexpected Supabase project URL.');
  if (!isPublishableKey(key)) throw new Error('A publishable or project anon key is required.');

  const email = process.env.PHASE3A_ADMIN_EMAIL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!email || !serviceKey || serviceKey === key || isPublishableKey(serviceKey)) {
    throw new Error('PHASE3A_ADMIN_EMAIL and a separate privileged SUPABASE_SERVICE_ROLE_KEY are required.');
  }
  const password = process.env.PHASE3A_ADMIN_PASSWORD || await hiddenPassword();
  const admin = createClient(url, key, clientOptions);
  const signedIn = requireSuccess(await admin.auth.signInWithPassword({ email, password }), 'ADMIN sign-in');
  const verified = requireSuccess(await admin.auth.getUser(), 'ADMIN UID verification');
  const uid = verified.user?.id;
  if (!uid || uid !== signedIn.user?.id) throw new Error('ADMIN UID verification failed.');
  const profile = requireSuccess(await admin.from('profiles').select('id,role').eq('id', uid).single(), 'ADMIN profile lookup');
  if (profile.id !== uid || profile.role !== 'ADMIN') throw new Error('Verified session must have ADMIN role.');
  // Fail before branch/user creation when the migration or fixture cleanup grants are missing.
  const service = createClient(url, serviceKey, clientOptions);
  for (const table of ['shifts', 'work_schedules']) {
    requireSuccess(await admin.from(table).select('id').limit(0), `ADMIN preflight for ${table}`);
    requireSuccess(await service.from(table).select('id').limit(0), `Fixture preflight for ${table}`);
  }
  requireSuccess(await service.auth.admin.listUsers({ page: 1, perPage: 1 }), 'Fixture Auth preflight');
  await confirmUserCleanup();

  const marker = 'P3A-' + randomBytes(6).toString('hex').toUpperCase();
  const branches = [];
  const accounts = [];
  console.log(`Project ${projectRef}, fixture marker ${marker}`);
  try {
    for (const label of ['A', 'B']) {
      const code = `${marker}-${label}`;
      const { id } = requireSuccess(await admin.from('branches').insert({
        branch_code: code, name: code, address: 'Phase 3A test fixture',
        latitude: 10.776889, longitude: 106.700806,
      }).select('id').single(), 'Create fixture branch');
      branches.push({ id, code });
      console.log(`Fixture branch ${label} ${id}`);
    }
    for (const [label, role, branch] of [['MANAGER_A', 'MANAGER', branches[0]], ['EMPLOYEE_A', 'EMPLOYEE', branches[0]], ['EMPLOYEE_B', 'EMPLOYEE', branches[1]]]) {
      const fixtureEmail = `${marker.toLowerCase()}-${label.toLowerCase().replace('_', '-')}@example.com`;
      const fixturePassword = randomBytes(24).toString('base64url') + '!a9';
      const { user } = requireSuccess(await service.auth.admin.createUser({
        email: fixtureEmail, password: fixturePassword, email_confirm: true,
      }), 'Create fixture Auth user');
      accounts.push({ id: user.id, email: fixtureEmail });
      console.log(`Fixture user ${label} ${user.id}`);
      requireSuccess(await service.rpc('admin_create_employee_record', {
        requested_caller_id: uid, requested_user_id: user.id, requested_full_name: `${marker} ${label}`,
        requested_role: role, requested_employee_code: `${marker}-${label}`, requested_phone: null,
        requested_employment_type: 'FULL_TIME', requested_start_date: new Date().toISOString().slice(0, 10),
        requested_branch_id: branch.id,
      }), 'Create fixture employee record');
      childEnv[`PHASE3A_${label}_UID`] = user.id;
      childEnv[`PHASE3A_${label}_EMAIL`] = fixtureEmail;
      childEnv[`PHASE3A_${label}_PASSWORD`] = fixturePassword;
    }
    jest({
      ...childEnv, EXPO_PUBLIC_SUPABASE_URL: url, EXPO_PUBLIC_SUPABASE_KEY: key,
      PHASE3A_RUN_LIVE: 'YES', PHASE3A_FIXTURE_MARKER: marker,
      PHASE3A_ADMIN_UID: uid, PHASE3A_ADMIN_EMAIL: email, PHASE3A_ADMIN_PASSWORD: password,
      PHASE3A_BRANCH_A_ID: branches[0].id, PHASE3A_BRANCH_B_ID: branches[1].id,
    });
  } finally {
    await cleanup(service, branches, accounts, marker);
    console.log(`Fixture cleanup finished for ${marker}.`);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
