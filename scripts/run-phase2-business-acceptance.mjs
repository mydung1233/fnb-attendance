import { randomInt } from 'node:crypto';
import { access, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { createClient } from '@supabase/supabase-js';
import validation from './phase2-fixture-validation.cjs';
import environment from './phase2-environment.cjs';
import safety from './phase2-safety.cjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = process.env.PHASE2_FIXTURE_MANIFEST ?? path.join(root, '.phase2-test-fixture-manifest.json');
const acceptanceManifestPath = process.env.PHASE2_BUSINESS_ACCEPTANCE_MANIFEST ?? path.join(root, '.phase2-business-acceptance-manifest.json');
const projectRef = process.env.PHASE2_STAGING_PROJECT_REF ?? 'bxsnyhzcewnzkpcvumlo';
const tag = process.env.PHASE2_FIXTURE_TAG ?? 'EBC7B69D8C1B';
const { url, publishableKey, serviceKey, adminPassword, expoPassword } = environment.requireBusinessAcceptanceEnvironment();

const marker = `P2-ACCEPT-${tag}`;
const positiveEmail = `phase2-${tag.toLowerCase()}-acceptance-positive@example.com`;
const positiveEmployeeCode = `${marker}-EMP`;
const confirmationPhrase = `RUN PHASE2 BUSINESS ACCEPTANCE WRITES ${tag}`;

function password() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*_-+=';
  let value = '';
  while (value.length < 24) value += alphabet[randomInt(alphabet.length)];
  return value;
}

async function confirm() {
  const rl = readline.createInterface({ input, output });
  try { return await rl.question(`Type ${confirmationPhrase} to continue: `); }
  finally { rl.close(); }
}

async function assertNoAcceptanceManifest() {
  try { await access(acceptanceManifestPath); throw new Error(`Existing acceptance manifest found at ${acceptanceManifestPath}; cleanup it explicitly before rerunning.`); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

async function saveAcceptanceManifest(value) {
  await writeFile(acceptanceManifestPath, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
}

function assertError(result, label) {
  if (!result.error) throw new Error(`${label} unexpectedly succeeded.`);
}

async function main() {
  safety.assertStagingTarget(url, 'Phase 2 business acceptance');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const manifestCheck = validation.validateManifest(manifest, projectRef);
  if (!manifestCheck.ok || manifest.tag !== tag) throw new Error(`Fixture manifest validation failed for required tag ${tag}.`);
  if (new URL(url).hostname.split('.')[0] !== projectRef) throw new Error('Supabase project ref mismatch.');
  await assertNoAcceptanceManifest();

  const admin = createClient(url, publishableKey, { auth: { persistSession: false } });
  const service = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { error: signInError } = await admin.auth.signInWithPassword({ email: 'admin@gmail.com', password: adminPassword });
  if (signInError) throw new Error(`ADMIN sign-in failed (code=${signInError.code ?? 'unknown'}, status=${signInError.status ?? 'unknown'}).`);
  const { data: adminUser, error: userError } = await admin.auth.getUser();
  if (userError || !adminUser.user) throw new Error('ADMIN session could not be verified.');
  const { data: adminProfile, error: adminProfileError } = await admin.from('profiles').select('role').eq('id', adminUser.user.id).single();
  if (adminProfileError || adminProfile?.role !== 'ADMIN') throw new Error('Authenticated user is not ADMIN.');

  const branchA = manifest.branches[0];
  const branchB = manifest.branches[1];
  const employeeA = manifest.accounts[1];
  const managerA = manifest.accounts[0];
  const existingBranch = await service.from('branches').select('*').eq('id', branchA.id).single();
  if (existingBranch.error || existingBranch.data?.branch_code !== branchA.branch_code) throw new Error('Branch A marker verification failed.');
  const existingEmployee = await service.from('employees').select('*').eq('user_id', employeeA.userId).single();
  if (existingEmployee.error || existingEmployee.data?.employee_code !== employeeA.employeeCode) throw new Error('Employee A marker verification failed.');

  const phrase = await confirm();
  if (phrase !== confirmationPhrase) throw new Error('Exact business-acceptance confirmation was not provided; no remote writes were attempted.');

  const duplicateBranch = await admin.from('branches').insert({
    branch_code: branchA.branch_code.toLowerCase(), name: 'P2 duplicate branch', address: 'negative test',
    latitude: 10.776889, longitude: 106.700806, attendance_radius_m: 100,
  });
  assertError(duplicateBranch, 'Duplicate branch code');
  const branchCount = await service.from('branches').select('id', { count: 'exact', head: true }).eq('branch_code', branchA.branch_code);
  if (branchCount.error || branchCount.count !== 1) throw new Error('Duplicate branch verification failed.');

  const duplicateEmployee = await admin.functions.invoke('admin-create-employee', { body: {
    email: `phase2-${tag.toLowerCase()}-duplicate-code@example.com`, password: password(), fullName: 'P2 duplicate employee code',
    employeeCode: employeeA.employeeCode, role: 'EMPLOYEE', employmentType: 'FULL_TIME', startDate: '2026-12-01', branchId: branchA.id,
  } });
  if (!duplicateEmployee.error) throw new Error('Duplicate employee code unexpectedly succeeded.');
  const duplicateEmployeeRows = await service.from('employees').select('user_id').eq('employee_code', employeeA.employeeCode);
  if (duplicateEmployeeRows.error || duplicateEmployeeRows.data?.length !== 1) throw new Error('Duplicate employee verification failed.');

  const duplicateEmail = await admin.functions.invoke('admin-create-employee', { body: {
    email: managerA.email, password: password(), fullName: 'P2 duplicate email', employeeCode: `${marker}-EMAIL`,
    role: 'EMPLOYEE', employmentType: 'FULL_TIME', startDate: '2026-12-01', branchId: branchA.id,
  } });
  if (!duplicateEmail.error) throw new Error('Duplicate email unexpectedly succeeded.');
  const duplicateEmailRows = await service.from('employees').select('user_id').eq('employee_code', `${marker}-EMAIL`);
  if (duplicateEmailRows.error || duplicateEmailRows.data?.length !== 0) throw new Error('Duplicate email left business data.');

  for (const [label, fields] of [['invalid GPS', { branch_code: `${marker}-GPS`, name: 'P2 invalid GPS', address: 'negative test', latitude: 91, longitude: 106, attendance_radius_m: 100 }], ['invalid radius', { branch_code: `${marker}-RAD`, name: 'P2 invalid radius', address: 'negative test', latitude: 10, longitude: 106, attendance_radius_m: 9 }]]) {
    const invalid = await admin.from('branches').insert(fields);
    assertError(invalid, label);
    const markerRows = await service.from('branches').select('id').eq('branch_code', fields.branch_code);
    if (markerRows.error || markerRows.data?.length !== 0) throw new Error(`${label} left database data.`);
  }

  const positive = await admin.functions.invoke('admin-create-employee', { body: {
    email: positiveEmail, password: password(), fullName: `P2 ACCEPTANCE ${tag}`, employeeCode: positiveEmployeeCode,
    role: 'EMPLOYEE', employmentType: 'FULL_TIME', startDate: '2026-12-01', branchId: branchA.id,
  } });
  if (positive.error || !positive.data?.userId) throw new Error(`ADMIN Edge Function positive create failed: ${positive.error?.message ?? 'unknown error'}`);
  const positiveUserId = positive.data.userId;
  const positiveRows = await service.from('employees').select('user_id,employee_code').eq('user_id', positiveUserId).single();
  if (positiveRows.error || positiveRows.data?.employee_code !== positiveEmployeeCode) throw new Error('Positive Edge Function database verification failed.');
  await saveAcceptanceManifest({ schemaVersion: 1, projectRef, fixtureTag: tag, marker, createdAt: new Date().toISOString(), positiveAccount: { userId: positiveUserId, email: positiveEmail, employeeCode: positiveEmployeeCode, branchId: branchA.id } });

  const manager = createClient(url, publishableKey, { auth: { persistSession: false } });
  const { error: managerSignInError } = await manager.auth.signInWithPassword({ email: managerA.email, password: expoPassword });
  if (managerSignInError) throw new Error(`MANAGER sign-in failed (code=${managerSignInError.code ?? 'unknown'}, status=${managerSignInError.status ?? 'unknown'}).`);

  const originalBranch = await service.from('branches').select('is_active').eq('id', branchA.id).single();
  if (originalBranch.error) throw new Error('Could not read Branch A active state.');
  try {
    const inactiveBranch = await admin.from('branches').update({ is_active: false }).eq('id', branchA.id);
    if (inactiveBranch.error) throw inactiveBranch.error;
    const hiddenBranch = await manager.from('branches').select('id').eq('id', branchA.id);
    if (hiddenBranch.error || hiddenBranch.data?.length !== 0) throw new Error('Inactive branch remained visible to MANAGER.');
  } finally {
    await admin.from('branches').update({ is_active: originalBranch.data.is_active }).eq('id', branchA.id);
  }
  const branchRestored = await service.from('branches').select('is_active').eq('id', branchA.id).single();
  if (branchRestored.error || branchRestored.data?.is_active !== originalBranch.data.is_active) throw new Error('Branch active state was not restored.');

  const originalEmployee = await service.from('employees').select('is_active').eq('user_id', employeeA.userId).single();
  if (originalEmployee.error) throw new Error('Could not read Employee A active state.');
  try {
    const inactiveEmployee = await admin.from('employees').update({ is_active: false }).eq('user_id', employeeA.userId);
    if (inactiveEmployee.error) throw inactiveEmployee.error;
    const hiddenEmployee = await manager.rpc('list_employee_directory', { user_filter: employeeA.userId, active_filter: true });
    if (hiddenEmployee.error || hiddenEmployee.data?.length !== 0) throw new Error('Inactive employee remained in active directory.');
  } finally {
    await admin.from('employees').update({ is_active: originalEmployee.data.is_active }).eq('user_id', employeeA.userId);
  }
  const employeeRestored = await service.from('employees').select('is_active').eq('user_id', employeeA.userId).single();
  if (employeeRestored.error || employeeRestored.data?.is_active !== originalEmployee.data.is_active) throw new Error('Employee active state was not restored.');

  const assignment = await service.from('branch_assignments').select('branch_id').eq('user_id', employeeA.userId).is('ended_at', null).single();
  if (assignment.error || assignment.data?.branch_id !== branchA.id) throw new Error('Employee A is not restored to Branch A.');
  console.log('PHASE 2 BUSINESS ACCEPTANCE: PASS');
  console.log(`Supplementary acceptance manifest saved without credentials: ${acceptanceManifestPath}`);
}

main().catch((error) => { console.error(`Phase 2 business acceptance stopped: ${error.message}`); process.exitCode = 1; });
