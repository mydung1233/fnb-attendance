import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { fileURLToPath } from 'node:url';

if (process.env.PHASE4A_RUN_LIVE !== 'YES') {
  throw new Error('Explicit opt-in required: PHASE4A_RUN_LIVE=YES');
}
const origin = 'https://bxsnyhzcewnzkpcvumlo.supabase.co';
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
if (url !== origin && url !== origin + '/') throw new Error('Unexpected Phase 4A development target');

const key = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? '';
if (!/^sb_publishable_[\w-]+$/.test(key)) {
  let claims;
  try {
    const jwt = key.split('.');
    if (jwt.length !== 3 || jwt.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) throw new Error();
    claims = JSON.parse(Buffer.from(jwt[1], 'base64url').toString());
  } catch {
    throw new Error('A publishable or development anon key is required');
  }
  if (claims?.role !== 'anon' || claims.ref !== 'bxsnyhzcewnzkpcvumlo') {
    throw new Error('A publishable or development anon key is required');
  }
}

const mode = process.argv[2] ?? 'negative';
if (process.argv.length > 3 || !['negative', 'positive'].includes(mode)) {
  throw new Error('Select exactly one Phase 4A suite: negative or positive');
}

const roleNames = ['ADMIN', 'MANAGER', 'EMPLOYEE'];
const accountNames = roleNames.flatMap((role) => ['EMAIL', 'PASSWORD', 'UID'].map((field) => 'PHASE4A_' + role + '_' + field));
const positiveFixtureNames = [
  'PHASE4A_FOREIGN_ATTENDANCE_SCHEDULE_ID',
  'PHASE4A_EMPLOYEE_OWN_SCHEDULE_ID',
  'PHASE4A_MANAGER_HISTORICAL_SCHEDULE_ID',
  'PHASE4A_MANAGER_OUTSIDE_SCHEDULE_ID',
  'PHASE4A_MANAGER_BRANCH_ID',
];
const fixtureNames = mode === 'positive' ? [...accountNames, ...positiveFixtureNames] : accountNames;
const uidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
for (const name of fixtureNames) {
  const value = process.env[name];
  if (!value?.trim() || (/(?:_UID|_ID)$/.test(name) && !uidPattern.test(value))
    || (name.endsWith('_EMAIL') && !/^[^@\s]+@[^@\s]+$/.test(value))) {
    throw new Error('Missing or malformed fixture setting: ' + name);
  }
}
if (new Set(roleNames.map((role) => process.env['PHASE4A_' + role + '_UID'].toLowerCase())).size !== 3) {
  throw new Error('Fixture accounts must be distinct');
}

const root = fileURLToPath(new URL('../', import.meta.url));
const file = mode === 'negative' ? 'tests/supabase.phase4a.negative.integration.test.ts'
  : 'tests/supabase.phase4a.integration.test.ts';
const config = 'jest.phase2.integration.config.js';
const jest = 'node_modules/jest/bin/jest.js';
for (const path of [config, file, jest]) {
  if (!statSync(resolve(root, path), { throwIfNoEntry: false })?.isFile()) {
    throw new Error('Live preflight file unavailable: ' + path);
  }
}

const childNames = new Set([...fixtureNames, 'EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_KEY',
  'PHASE4A_RUN_LIVE', 'PATH', 'SYSTEMROOT', 'TEMP', 'TMP', 'USERPROFILE']);
const env = Object.fromEntries([...childNames]
  .filter((name) => process.env[name] !== undefined)
  .map((name) => [name, process.env[name]]));

for (const role of roleNames) {
  const prefix = 'PHASE4A_' + role + '_';
  try {
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await client.auth.signInWithPassword({
      email: env[prefix + 'EMAIL'], password: env[prefix + 'PASSWORD'],
    });
    if (error || data.user?.id !== env[prefix + 'UID'].toLowerCase()) throw new Error();
    const profile = await client.from('profiles').select('id,role').eq('id', data.user.id).single();
    if (profile.error || profile.data?.id !== data.user.id || profile.data?.role !== role) throw new Error();
  } catch {
    throw new Error('Live preflight failed to verify the ' + role + ' fixture identity and role');
  }
}

// Capture the structured result without forwarding raw Auth or Jest diagnostics.
const run = spawnSync(process.execPath, [
  jest, '--config', config, '--testMatch=**/' + file, '--runTestsByPath', file, '--runInBand', '--json',
], { cwd: root, env: { ...env, PHASE4A_LIVE_RUNNER: 'YES' }, encoding: 'utf8' });

let report;
try {
  report = JSON.parse(run.stdout);
} catch {
  throw new Error('Live Jest did not produce a usable test report');
}
const suite = report.testResults?.[0];
if (run.error || run.status !== 0 || !report.success || report.numTotalTestSuites !== 1
  || report.testResults?.length !== 1 || resolve(suite?.name ?? '') !== resolve(root, file)
  || !(report.numPassedTests > 0) || report.numPassedTests !== report.numTotalTests
  || report.numPendingTests !== 0 || report.numTodoTests !== 0) {
  throw new Error('Live Jest failed or did not execute every test in the expected Phase 4A suite');
}
console.log('Phase 4A ' + mode + ' live ACL suite passed (' + report.numPassedTests + ' tests).');
