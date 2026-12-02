
import { readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { createClient } from '@supabase/supabase-js';
import safety from './phase2-safety.cjs';

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);

const manifestPath =
  process.env.PHASE2_BUSINESS_ACCEPTANCE_MANIFEST ??
  path.join(root, '.phase2-business-acceptance-manifest.json');

const projectRef = process.env.PHASE2_STAGING_PROJECT_REF ?? 'bxsnyhzcewnzkpcvumlo';
const tag = process.env.PHASE2_FIXTURE_TAG ?? 'EBC7B69D8C1B';

const expectedEmail =
  `phase2-${tag.toLowerCase()}-acceptance-positive@example.com`;

const expectedEmployeeCode = `P2-ACCEPT-${tag}-EMP`;

function refuse(message) {
  throw new Error(`Refusing cleanup: ${message}`);
}

async function main() {
  // 1. Validate environment
  const url =
    process.env.SUPABASE_URL ??
    process.env.EXPO_PUBLIC_SUPABASE_URL;

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    refuse('Supabase URL or service key is missing.');
  }
  safety.assertStagingTarget(url, 'Phase 2 business acceptance cleanup');

  if (!serviceKey.startsWith('sb_secret_')) {
    refuse('Expected a Supabase Secret Key.');
  }

  // 2. Validate exact project
  let parsedUrl;

  try {
    parsedUrl = new URL(url);
  } catch {
    refuse('Invalid Supabase URL.');
  }

  if (
    parsedUrl.protocol !== 'https:' ||
    parsedUrl.hostname !== `${projectRef}.supabase.co` ||
    parsedUrl.username ||
    parsedUrl.password
  ) {
    refuse('Supabase project URL mismatch.');
  }

  // 3. Read and validate manifest
  let acceptance;

  try {
    acceptance = JSON.parse(
      await readFile(manifestPath, 'utf8')
    );
  } catch {
    refuse('Cannot read business acceptance manifest.');
  }

  if (
    acceptance.projectRef !== projectRef ||
    acceptance.fixtureTag !== tag ||
    acceptance.marker !== `P2-ACCEPT-${tag}`
  ) {
    refuse('Manifest project or fixture marker mismatch.');
  }

  const account = acceptance.positiveAccount;

  if (
    !account?.userId ||
    account.email?.toLowerCase() !== expectedEmail ||
    account.employeeCode !== expectedEmployeeCode
  ) {
    refuse('Acceptance account marker mismatch.');
  }

  // 4. Connect using service key
  const admin = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });

  // 5. Verify exact Auth account
  const {
    data: authData,
    error: authError
  } = await admin.auth.admin.getUserById(account.userId);

  if (authError || !authData?.user) {
    refuse('Cannot verify target Auth account.');
  }

  if (
    authData.user.id !== account.userId ||
    authData.user.email?.toLowerCase() !== expectedEmail
  ) {
    refuse('Auth UID or email mismatch.');
  }

  // 6. Verify exact database role
  const {
    data: profile,
    error: profileError
  } = await admin
    .from('profiles')
    .select('id,role')
    .eq('id', account.userId)
    .single();

  if (
    profileError ||
    profile?.id !== account.userId ||
    profile?.role !== 'EMPLOYEE'
  ) {
    refuse('Target must be an existing EMPLOYEE, not another role.');
  }

  // 7. Verify exact employee record
  const {
    data: employee,
    error: employeeError
  } = await admin
    .from('employees')
    .select('user_id,employee_code')
    .eq('user_id', account.userId)
    .single();

  if (
    employeeError ||
    employee?.user_id !== account.userId ||
    employee?.employee_code !== expectedEmployeeCode
  ) {
    refuse('Employee record marker mismatch.');
  }

  // 8. Inspect assignments before deletion
  const {
    data: assignments,
    error: assignmentError
  } = await admin
    .from('branch_assignments')
    .select('branch_id,ended_at')
    .eq('user_id', account.userId);

  if (assignmentError) {
    refuse('Cannot verify branch assignments.');
  }

  if (!Array.isArray(assignments)) {
    refuse('Unexpected assignment response.');
  }

  if (account.branchId) {
    if (
      assignments.some(
        assignment => assignment.branch_id !== account.branchId
      )
    ) {
      refuse('Assignment references an unexpected branch.');
    }
  }

  // 9. Display exact deletion target
  console.log('\n=== PHASE 2 BUSINESS CLEANUP ===');
  console.log('Project:', projectRef);
  console.log('Fixture TAG:', tag);
  console.log('Target UID:', account.userId);
  console.log('Target email:', expectedEmail);
  console.log('Role:', profile.role);
  console.log('Employee code:', employee.employee_code);
  console.log('Assignment records:', assignments.length);

  console.log('\nOnly this supplementary test account will be deleted.');
  console.log('No branches or ADMIN accounts will be deleted.');

  // 10. Require exact confirmation
  const rl = readline.createInterface({
    input,
    output
  });

  let answer;

  try {
    answer = await rl.question(
      `\nType DELETE PHASE2 BUSINESS ACCEPTANCE DATA ${tag} to continue: `
    );
  } finally {
    rl.close();
  }

  if (
    answer !==
    `DELETE PHASE2 BUSINESS ACCEPTANCE DATA ${tag}`
  ) {
    refuse('Exact cleanup confirmation was not provided.');
  }

  // 11. Delete exact Auth user
  const {
    error: deleteError
  } = await admin.auth.admin.deleteUser(account.userId);

  if (deleteError) {
    throw new Error(
      `Auth deletion failed: ${deleteError.code ?? 'unknown error'}`
    );
  }

  console.log('\nAuth user deletion request completed.');

  // 12. Verify related records after deletion
  const checks = [
    {
      name: 'profiles',
      query: admin
        .from('profiles')
        .select('id')
        .eq('id', account.userId)
    },
    {
      name: 'employees',
      query: admin
        .from('employees')
        .select('user_id')
        .eq('user_id', account.userId)
    },
    {
      name: 'branch_assignments',
      query: admin
        .from('branch_assignments')
        .select('user_id')
        .eq('user_id', account.userId)
    }
  ];

  for (const check of checks) {
    const { data, error } = await check.query;

    if (error) {
      throw new Error(
        `Post-cleanup verification failed for ${check.name}: ${error.code ?? 'unknown error'}. Manifest retained for investigation.`
      );
    }

    if (data?.length !== 0) {
      throw new Error(
        `Post-cleanup verification failed: records remain in ${check.name}. Manifest retained for investigation.`
      );
    }

    console.log(`Verified ${check.name}: no remaining records.`);
  }

  // 13. Remove manifest only after successful verification
  await unlink(manifestPath);

  console.log('\n======================================');
  console.log('PHASE 2 BUSINESS ACCEPTANCE CLEANUP: PASS');
  console.log('Removed exactly one supplementary test account.');
  console.log('No branch deletion was performed.');
  console.log('Business acceptance manifest removed.');
  console.log('======================================\n');
}

main().catch(error => {
  console.error('\nBUSINESS CLEANUP STOPPED:', error.message);
  process.exitCode = 1;
});
