import { createClient } from '@supabase/supabase-js';
import { readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import validation from './phase2-fixture-validation.cjs';
import safety from './phase2-safety.cjs';

const url = process.env.SUPABASE_URL ?? process.env.EXPO_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const manifestPath = process.env.PHASE2_FIXTURE_MANIFEST ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.phase2-test-fixture-manifest.json');
let manifest = null;
try { manifest = JSON.parse(await readFile(manifestPath, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const manifestIds = manifest ? {
  PHASE2_BRANCH_A_ID: manifest.branches?.[0]?.id,
  PHASE2_BRANCH_B_ID: manifest.branches?.[1]?.id,
  PHASE2_MANAGER_A_UID: manifest.accounts?.[0]?.userId,
  PHASE2_EMPLOYEE_A_UID: manifest.accounts?.[1]?.userId,
  PHASE2_MANAGER_B_UID: manifest.accounts?.[2]?.userId,
  PHASE2_EMPLOYEE_B_UID: manifest.accounts?.[3]?.userId,
} : {};
const ids = ['PHASE2_BRANCH_A_ID', 'PHASE2_BRANCH_B_ID', 'PHASE2_MANAGER_A_UID', 'PHASE2_EMPLOYEE_A_UID', 'PHASE2_MANAGER_B_UID', 'PHASE2_EMPLOYEE_B_UID'];
if (!url || !serviceKey || ids.some((key) => !(process.env[key] ?? manifestIds[key]))) throw new Error('SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and exact Phase 2 fixture IDs or a valid manifest are required.');
safety.assertStagingTarget(url, 'Phase 2 fixture cleanup');

const getId = (key) => process.env[key] ?? manifestIds[key];
const branchIds = [getId('PHASE2_BRANCH_A_ID'), getId('PHASE2_BRANCH_B_ID')];
const userIds = [getId('PHASE2_MANAGER_A_UID'), getId('PHASE2_EMPLOYEE_A_UID'), getId('PHASE2_MANAGER_B_UID'), getId('PHASE2_EMPLOYEE_B_UID')];
const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
const rl = readline.createInterface({ input, output });
const answer = await rl.question('Type DELETE PHASE2 TEST FIXTURES to continue: ');
rl.close();
if (answer !== 'DELETE PHASE2 TEST FIXTURES') throw new Error('Exact confirmation was not provided. No remote writes were attempted.');

const { data: profiles, error: profileError } = await admin.from('profiles').select('id,role').in('id', userIds);
if (profileError) throw new Error(profileError.message);
if ((profiles ?? []).some((profile) => profile.role === 'ADMIN')) throw new Error('Refusing cleanup because an exact target UID has ADMIN role.');
const { data: employees, error: employeeError } = await admin.from('employees').select('user_id,employee_code').in('user_id', userIds);
if (employeeError) throw new Error(employeeError.message);
if ((employees ?? []).some((employee) => !employee.employee_code.startsWith('P2-'))) throw new Error('Refusing cleanup: an employee code is not a Phase 2 fixture marker.');
const { data: branches, error: branchReadError } = await admin.from('branches').select('id,branch_code,name').in('id', branchIds);
const branchValidation = validation.validateBranchMarkers(manifest, branches, branchReadError);
if (!branchValidation.ok) throw new Error(`Refusing cleanup: branch validation failed (${branchValidation.reason}): ${JSON.stringify(branchValidation.metadata)}`);

const { error: assignmentError } = await admin.from('branch_assignments').delete().in('user_id', userIds);
if (assignmentError) throw new Error(`Assignment cleanup failed: ${assignmentError.message}`);
for (const userId of userIds) {
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) throw new Error(`Auth cleanup failed for ${userId}: ${error.message}`);
}
const { error: branchError } = await admin.from('branches').delete().in('id', branchIds);
if (branchError) throw new Error(`Branch cleanup failed: ${branchError.message}`);
try { await unlink(manifestPath); } catch (error) { if (error.code !== 'ENOENT') throw error; }
console.log(`Removed exactly ${userIds.length} test Auth users and ${branchIds.length} test branches.`);
