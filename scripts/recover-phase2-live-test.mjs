import { randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { createClient } from '@supabase/supabase-js';
import { runPhase2LiveTests } from './run-phase2-live-test.mjs';
import validation from './phase2-fixture-validation.cjs';
import credentialLogic from './phase2-credential-logic.cjs';
import safety from './phase2-safety.cjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = process.env.PHASE2_FIXTURE_MANIFEST ?? path.join(root, '.phase2-test-fixture-manifest.json');
const projectRef = process.env.PHASE2_STAGING_PROJECT_REF ?? 'bxsnyhzcewnzkpcvumlo';
const url = process.env.SUPABASE_URL ?? process.env.EXPO_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_KEY;
if (!url || !publishableKey || !serviceKey) throw new Error('Public Supabase URL/key and SUPABASE_SERVICE_ROLE_KEY are required.');

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*_-+=';
function generatePassword() {
  let value = '';
  while (value.length < 24) value += alphabet[randomInt(alphabet.length)];
  return value;
}

function askHidden(question) {
  output.write(question);
  if (!input.isTTY || !input.setRawMode) throw new Error('An interactive PowerShell terminal is required for hidden credential input.');
  return new Promise((resolve, reject) => {
    let value = '';
    let finished = false;
    const onData = (chunk) => {
      for (const char of String(chunk)) {
        if (char === '\u0003') { cleanup(); reject(new Error('Cancelled.')); return; }
        if (char === '\r' || char === '\n') { cleanup(); output.write('\n'); resolve(value); return; }
        if (char === '\b' || char === '\u007f') value = value.slice(0, -1);
        else if (char !== '\u001b') value += char;
      }
    };
    const cleanup = () => {
      if (finished) return;
      finished = true;
      input.off('data', onData);
      if (input.isTTY && input.setRawMode) input.setRawMode(false);
      input.pause();
    };
    input.setRawMode(true); input.resume(); input.on('data', onData);
  });
}

async function main() {
  // Keep every remote validation before readline/raw-mode initialization. A
  // failed preflight must not leave a Windows stdin handle to be closed twice.
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const manifestValidation = validation.validateManifest(manifest, projectRef);
  if (!manifestValidation.ok) throw new Error(`Manifest validation failed (${manifestValidation.reason}).`);
  safety.assertStagingTarget(url, 'Phase 2 live recovery');
  if (new URL(url).hostname.split('.')[0] !== projectRef) throw new Error('Supabase project ref mismatch.');

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: branches, error: branchError } = await admin.from('branches').select('id,branch_code,name').in('id', manifest.branches.map((branch) => branch.id));
  const branchValidation = validation.validateBranchMarkers(manifest, branches, branchError);
  if (!branchValidation.ok) throw new Error(`Branch validation failed (${branchValidation.reason}): ${JSON.stringify(branchValidation.metadata)}`);
  const expectedRoles = ['MANAGER', 'EMPLOYEE', 'MANAGER', 'EMPLOYEE'];
  for (const [index, account] of manifest.accounts.entries()) {
    const { data: authData, error: authError } = await admin.auth.admin.getUserById(account.userId);
    if (authError || authData.user?.email?.toLowerCase() !== account.email.toLowerCase()) throw new Error(`Manifest/Auth email mismatch for ${account.label}.`);
    const { data: profile, error: profileError } = await admin.from('profiles').select('id,role').eq('id', account.userId).single();
    if (profileError || profile?.role !== expectedRoles[index]) throw new Error(`Role marker mismatch for ${account.label}.`);
    const { data: employee, error: employeeError } = await admin.from('employees').select('user_id,employee_code').eq('user_id', account.userId).single();
    if (employeeError || employee?.employee_code !== account.employeeCode) throw new Error(`Employee marker mismatch for ${account.label}.`);
    const { data: assignment, error: assignmentError } = await admin.from('branch_assignments').select('branch_id').eq('user_id', account.userId).is('ended_at', null).single();
    if (assignmentError || assignment?.branch_id !== account.branchId) throw new Error(`Branch assignment mismatch for ${account.label}.`);
  }

  let rl = null;
  let adminPassword = '';
  const credentials = {};
  const passwords = [];
  const passwordKeys = ['PHASE2_MANAGER_A_PASSWORD', 'PHASE2_EMPLOYEE_A_PASSWORD', 'PHASE2_MANAGER_B_PASSWORD', 'PHASE2_EMPLOYEE_B_PASSWORD'];
  try {
    rl = readline.createInterface({ input, output });
    const confirmation = await rl.question('Type RESET AND TEST PHASE2 FIXTURES to continue: ');
    if (confirmation !== 'RESET AND TEST PHASE2 FIXTURES') throw new Error('Exact reset confirmation was not provided. No password reset was attempted.');
    rl.close();
    rl = null;

    adminPassword = credentialLogic.getEnvironmentPassword('PHASE2_ADMIN_PASSWORD');
    if (adminPassword === null) adminPassword = await askHidden('Existing ADMIN password for live tests: ');
    const client = createClient(url, publishableKey, { auth: { persistSession: false } });
    const { error: adminSignInError } = await client.auth.signInWithPassword({ email: 'admin@gmail.com', password: adminPassword });
    if (adminSignInError) throw new Error(`ADMIN sign-in failed (${credentialLogic.formatAuthFailure(adminSignInError)}); no test password was reset.`);
    const { data: adminUser, error: adminUserError } = await client.auth.getUser();
    if (adminUserError || adminUser.user?.email?.toLowerCase() !== 'admin@gmail.com') throw new Error('Authenticated user is not the required ADMIN account; no test password was reset.');
    const { data: adminProfile, error: adminProfileError } = await client.from('profiles').select('role').eq('id', adminUser.user.id).single();
    if (adminProfileError || adminProfile?.role !== 'ADMIN') throw new Error('Authenticated account is not ADMIN; no test password was reset.');

    Object.assign(credentials, {
      PHASE2_ADMIN_EMAIL: 'admin@gmail.com',
      PHASE2_ADMIN_PASSWORD: adminPassword,
      PHASE2_MANAGER_A_EMAIL: manifest.accounts[0].email,
      PHASE2_EMPLOYEE_A_EMAIL: manifest.accounts[1].email,
      PHASE2_MANAGER_B_EMAIL: manifest.accounts[2].email,
      PHASE2_EMPLOYEE_B_EMAIL: manifest.accounts[3].email,
    });
    for (const [index, account] of manifest.accounts.entries()) {
      const password = generatePassword();
      passwords.push(password);
      const { error } = await admin.auth.admin.updateUserById(account.userId, { password });
      if (error) throw new Error(`Password reset failed for ${account.label}.`);
      credentials[passwordKeys[index]] = password;
    }

    const ids = {
      PHASE2_BRANCH_A_ID: manifest.branches[0].id,
      PHASE2_BRANCH_B_ID: manifest.branches[1].id,
      PHASE2_MANAGER_A_UID: manifest.accounts[0].userId,
      PHASE2_EMPLOYEE_A_UID: manifest.accounts[1].userId,
      PHASE2_MANAGER_B_UID: manifest.accounts[2].userId,
      PHASE2_EMPLOYEE_B_UID: manifest.accounts[3].userId,
    };
    const exitCode = await runPhase2LiveTests({ credentials, ids });
    console.log(exitCode === 0 ? 'PHASE 2 RECOVERY LIVE TESTS: PASS' : `PHASE 2 RECOVERY LIVE TESTS: FAIL (exit ${exitCode})`);
    process.exitCode = exitCode;
  } finally {
    if (rl) rl.close();
    if (input.isTTY && typeof input.setRawMode === 'function') input.setRawMode(false);
    for (const key of passwordKeys) credentials[key] = '';
    credentials.PHASE2_ADMIN_PASSWORD = '';
    adminPassword = '';
    process.env.PHASE2_ADMIN_PASSWORD = '';
    for (let index = 0; index < passwords.length; index += 1) passwords[index] = '';
  }
}

main().catch((error) => { console.error(`Phase 2 recovery stopped: ${error.message}`); process.exitCode = 1; });
