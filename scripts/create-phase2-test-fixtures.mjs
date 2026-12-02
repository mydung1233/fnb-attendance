import { createClient } from '@supabase/supabase-js';
import readline from 'node:readline/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stdin as input, stdout as output } from 'node:process';
import safety from './phase2-safety.cjs';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_KEY;
if (!url || !publishableKey) throw new Error('EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY are required.');

let partialManifest = null;
export function getPartialPhase2Manifest() { return partialManifest; }

function validateAccounts(accounts, adminEmail, tag) {
  if (!Array.isArray(accounts) || accounts.length !== 4) throw new Error('Exactly four test accounts are required.');
  const normalizedEmails = accounts.map(({ email }) => String(email).trim().toLowerCase());
  if (new Set(normalizedEmails).size !== normalizedEmails.length) throw new Error('Test email addresses must be distinct.');
  if (normalizedEmails.some((email) => !email.includes(`phase2-${tag.toLowerCase()}`))) throw new Error(`Every test email must contain the unique marker phase2-${tag.toLowerCase()}.`);
  if (normalizedEmails.includes(String(adminEmail).trim().toLowerCase())) throw new Error('A test email cannot equal the ADMIN email.');
  const expectedRoles = ['MANAGER', 'EMPLOYEE', 'MANAGER', 'EMPLOYEE'];
  if (accounts.some((account, index) => account.role !== expectedRoles[index])) throw new Error('Test accounts must be ordered Manager A, Employee A, Manager B, Employee B.');
}

export async function createPhase2Fixtures({ adminEmail, adminPassword, accounts, confirmation, tag = Date.now().toString(36).slice(-6).toUpperCase(), client = null }) {
  const manifest = { schemaVersion: 1, projectRef: process.env.PHASE2_STAGING_PROJECT_REF ?? 'bxsnyhzcewnzkpcvumlo', tag, createdAt: new Date().toISOString(), branches: [], accounts: [] };
  partialManifest = manifest;
  validateAccounts(accounts, adminEmail, tag);
  if (confirmation !== 'CREATE AND TEST PHASE2 FIXTURES' && confirmation !== 'CREATE PHASE2 TEST FIXTURES') throw new Error('Exact creation confirmation was not provided.');

  const supabase = client ?? createClient(url, publishableKey, { auth: { persistSession: false } });
  if (!client) {
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: adminEmail, password: adminPassword });
    if (signInError) throw new Error(`ADMIN sign-in failed (${signInError.status ?? 'unknown'}).`);
  }
  const { data: authUser, error: authUserError } = await supabase.auth.getUser();
  if (authUserError || !authUser.user) throw new Error('ADMIN session could not be verified.');
  const { data: adminProfile, error: profileError } = await supabase.from('profiles').select('id,role').eq('id', authUser.user.id).single();
  if (profileError || adminProfile?.role !== 'ADMIN') throw new Error('The signed-in account is not an ADMIN.');

  for (const [suffix, name] of [['A', 'PHASE2 TEST BRANCH A'], ['B', 'PHASE2 TEST BRANCH B']]) {
    const { data, error } = await supabase.from('branches').insert({
      branch_code: `P2-${suffix}-${tag}`,
      name,
      address: `Phase 2 test ${suffix}`,
      latitude: suffix === 'A' ? 10.776889 : 10.780000,
      longitude: suffix === 'A' ? 106.700806 : 106.705000,
      attendance_radius_m: 100,
    }).select('id,branch_code').single();
    if (error || !data) throw new Error(`Branch ${suffix} creation failed: ${error?.message ?? 'unknown error'}`);
    manifest.branches.push(data);
  }

  for (const [index, account] of accounts.entries()) {
    const branch = index < 2 ? manifest.branches[0] : manifest.branches[1];
    const employeeCode = `P2-${index % 2 === 0 ? 'M' : 'E'}-${index < 2 ? 'A' : 'B'}-${tag}`;
    const { data, error } = await supabase.functions.invoke('admin-create-employee', {
      body: {
        email: account.email.trim().toLowerCase(),
        password: account.password,
        fullName: `PHASE2 TEST ${account.label.toUpperCase()} ${tag}`,
        employeeCode,
        role: account.role,
        employmentType: 'FULL_TIME',
        startDate: new Date().toISOString().slice(0, 10),
        branchId: branch.id,
      },
    });
    if (error || !data?.userId) throw new Error(`Edge Function failed for ${account.label}: ${error?.message ?? 'unknown error'}`);
    manifest.accounts.push({ label: account.label, role: account.role, email: account.email.trim().toLowerCase(), employeeCode, userId: data.userId, branchId: branch.id });
  }
  return manifest;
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
  safety.assertStagingTarget(url, 'Phase 2 fixture creation');
  const rl = readline.createInterface({ input, output });
  const tag = Date.now().toString(36).slice(-6).toUpperCase();
  console.log(`Use dedicated test email addresses containing marker PHASE2-${tag}; do not use personal addresses.`);
  const adminEmail = await rl.question('Existing ADMIN email (not modified): ');
  const adminPassword = await askHidden('Existing ADMIN password: ');
  const accounts = [];
  for (const [label, role] of [['Manager A', 'MANAGER'], ['Employee A', 'EMPLOYEE'], ['Manager B', 'MANAGER'], ['Employee B', 'EMPLOYEE']]) {
    const email = await rl.question(`${label} email (dedicated test account): `);
    const password = await askHidden(`${label} password: `);
    accounts.push({ label, role, email, password });
  }
  const confirmation = await rl.question('Type CREATE PHASE2 TEST FIXTURES to continue: ');
  rl.close();
  try {
    const manifest = await createPhase2Fixtures({ adminEmail, adminPassword, accounts, confirmation, tag });
    console.log(JSON.stringify({ warning: 'Record this manifest securely; passwords are not printed.', ...manifest }, null, 2));
    console.log('Creation complete. Do not run cleanup until explicit confirmation.');
  } catch (error) {
    console.error(`Fixture creation stopped: ${error.message}`);
    if (partialManifest?.branches.length || partialManifest?.accounts.length) console.error(JSON.stringify({ warning: 'Partial manifest; passwords are not printed.', ...partialManifest }, null, 2));
    console.error('If any branch or account was created, inspect the exact IDs before retrying and use the confirmed cleanup script only with those IDs.');
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((error) => { console.error(error.message); process.exitCode = 1; });
