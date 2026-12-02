import { randomBytes, randomInt } from 'node:crypto';
import { access, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { createClient } from '@supabase/supabase-js';
import { createPhase2Fixtures, getPartialPhase2Manifest } from './create-phase2-test-fixtures.mjs';
import { runPhase2LiveTests, smokePhase2Jest } from './run-phase2-live-test.mjs';
import credentialLogic from './phase2-credential-logic.cjs';
import safety from './phase2-safety.cjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(root, '.phase2-test-fixture-manifest.json');
const projectRef = process.env.PHASE2_STAGING_PROJECT_REF ?? 'bxsnyhzcewnzkpcvumlo';
const adminEmail = 'admin@gmail.com';
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_KEY;
if (!url || !publishableKey) throw new Error('EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY are required.');

function generateTag() { return randomBytes(6).toString('hex').toUpperCase(); }

function generatePassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*_-+=';
  let password = '';
  while (password.length < 24) password += alphabet[randomInt(alphabet.length)];
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[!@#$%^&*\-_+=]/.test(password)) return generatePassword();
  return password;
}

function askHidden(question) {
  output.write(question);
  if (!input.isTTY || !input.setRawMode) throw new Error('An interactive PowerShell terminal is required for hidden credential input.');
  return new Promise((resolve, reject) => {
    let value = '';
    const onData = (chunk) => {
      for (const char of String(chunk)) {
        if (char === '\u0003') { cleanup(); reject(new Error('Cancelled.')); return; }
        if (char === '\r' || char === '\n') { cleanup(); output.write('\n'); resolve(value); return; }
        if (char === '\b' || char === '\u007f') value = value.slice(0, -1);
        else if (char !== '\u001b') value += char;
      }
    };
    const cleanup = () => { input.setRawMode(false); input.off('data', onData); input.pause(); };
    input.setRawMode(true); input.resume(); input.on('data', onData);
  });
}

function getAdminPassword() {
  const supplied = credentialLogic.getEnvironmentPassword('PHASE2_ADMIN_PASSWORD');
  return supplied === null ? askHidden('ADMIN password for admin@gmail.com: ') : supplied;
}

async function assertProject() {
  const host = new URL(url).hostname.split('.')[0];
  if (host !== projectRef) throw new Error(`Supabase project ref mismatch: expected ${projectRef}, received ${host}.`);
}

async function assertNoPendingManifest() {
  try {
    await access(manifestPath);
    throw new Error(`A previous fixture manifest exists at ${manifestPath}. Cleanup that fixture set before starting another run.`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function saveManifest(manifest) {
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
}

async function main() {
  safety.assertStagingTarget(url, 'Phase 2 fixture automation');
  await assertProject();
  await assertNoPendingManifest();
  const smokeCode = await smokePhase2Jest();
  if (smokeCode !== 0) throw new Error('Phase 2 Jest smoke test failed; no fixture creation was attempted.');
  console.log('Phase 2 Jest smoke test: PASS');
  const tag = generateTag();
  const testDomain = 'example.com';
  console.log(`Project verified: ${projectRef}`);
  console.log(`Generated fixture tag: ${tag}`);
  console.log(`Test emails use reserved non-personal domain: ${testDomain}`);

  let adminPassword = '';
  let accounts = [];
  let credentials = {};
  try {
  adminPassword = await getAdminPassword();
  const client = createClient(url, publishableKey, { auth: { persistSession: false } });
  const { error: signInError } = await client.auth.signInWithPassword({ email: adminEmail, password: adminPassword });
  if (signInError) throw new Error(`ADMIN sign-in failed (${credentialLogic.formatAuthFailure(signInError)}).`);
  const { data: currentUser, error: userError } = await client.auth.getUser();
  if (userError || currentUser.user?.email?.toLowerCase() !== adminEmail) throw new Error('Authenticated user is not the required ADMIN account.');
  const { data: profile, error: profileError } = await client.from('profiles').select('id,role').eq('id', currentUser.user.id).single();
  if (profileError || profile?.role !== 'ADMIN') throw new Error('The authenticated account does not have database role ADMIN.');

  accounts = [
    { label: 'Manager A', role: 'MANAGER', email: `phase2-${tag.toLowerCase()}-manager-a@${testDomain}`, password: generatePassword() },
    { label: 'Employee A', role: 'EMPLOYEE', email: `phase2-${tag.toLowerCase()}-employee-a@${testDomain}`, password: generatePassword() },
    { label: 'Manager B', role: 'MANAGER', email: `phase2-${tag.toLowerCase()}-manager-b@${testDomain}`, password: generatePassword() },
    { label: 'Employee B', role: 'EMPLOYEE', email: `phase2-${tag.toLowerCase()}-employee-b@${testDomain}`, password: generatePassword() },
  ];
  console.log('Ready to create exactly two branches and four test accounts.');
  const rl = readline.createInterface({ input, output });
  const confirmation = await rl.question('Type CREATE AND TEST PHASE2 FIXTURES to continue: ');
  rl.close();
  if (confirmation !== 'CREATE AND TEST PHASE2 FIXTURES') throw new Error('Exact creation confirmation was not provided. No remote writes were attempted.');

  let manifest;
  try {
    manifest = await createPhase2Fixtures({ adminEmail, adminPassword, accounts, confirmation, tag, client });
    await saveManifest(manifest);
  } catch (error) {
    const partial = getPartialPhase2Manifest();
    if (partial?.branches.length || partial?.accounts.length) {
      try { await saveManifest(partial); } catch { /* Preserve the original failure without logging credentials. */ }
      console.error(`Partial fixture manifest retained at ${manifestPath}. Cleanup is manual and separate.`);
    }
    throw error;
  }

  const ids = {
    PHASE2_BRANCH_A_ID: manifest.branches[0].id,
    PHASE2_BRANCH_B_ID: manifest.branches[1].id,
    PHASE2_MANAGER_A_UID: manifest.accounts[0].userId,
    PHASE2_EMPLOYEE_A_UID: manifest.accounts[1].userId,
    PHASE2_MANAGER_B_UID: manifest.accounts[2].userId,
    PHASE2_EMPLOYEE_B_UID: manifest.accounts[3].userId,
  };
  credentials = {
    PHASE2_ADMIN_EMAIL: adminEmail,
    PHASE2_ADMIN_PASSWORD: adminPassword,
    PHASE2_MANAGER_A_EMAIL: accounts[0].email,
    PHASE2_MANAGER_A_PASSWORD: accounts[0].password,
    PHASE2_EMPLOYEE_A_EMAIL: accounts[1].email,
    PHASE2_EMPLOYEE_A_PASSWORD: accounts[1].password,
    PHASE2_MANAGER_B_EMAIL: accounts[2].email,
    PHASE2_MANAGER_B_PASSWORD: accounts[2].password,
    PHASE2_EMPLOYEE_B_EMAIL: accounts[3].email,
    PHASE2_EMPLOYEE_B_PASSWORD: accounts[3].password,
  };
  console.log(`Fixture manifest saved without credentials: ${manifestPath}`);
  const exitCode = await runPhase2LiveTests({ credentials, ids });
  console.log(exitCode === 0 ? 'PHASE 2 AUTOMATED LIVE TESTS: PASS' : `PHASE 2 AUTOMATED LIVE TESTS: FAIL (exit ${exitCode})`);
  for (const account of accounts) account.password = '';
  adminPassword = '';
  for (const key of Object.keys(credentials)) if (key.endsWith('_PASSWORD')) credentials[key] = '';
  process.exitCode = exitCode;
  } finally {
    adminPassword = '';
    process.env.PHASE2_ADMIN_PASSWORD = '';
    for (const account of accounts) account.password = '';
    for (const key of Object.keys(credentials)) if (key.endsWith('_PASSWORD')) credentials[key] = '';
  }
}

main().catch((error) => { console.error(`Phase 2 automated test stopped: ${error.message}`); process.exitCode = 1; });
