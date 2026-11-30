import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceRoleKey) {
  throw new Error('Required environment variables are missing: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
}

const managerId = process.env.PHASE1_TEST_MANAGER_UID;
const employeeId = process.env.PHASE1_TEST_EMPLOYEE_UID;
if (!managerId || !employeeId || managerId === employeeId) {
  throw new Error('Set two different PHASE1_TEST_MANAGER_UID and PHASE1_TEST_EMPLOYEE_UID values.');
}

const rl = createInterface({ input, output });
try {
  const confirmation = await rl.question('Type DELETE PHASE1 TEST USERS to confirm permanent test-account deletion: ');
  if (confirmation !== 'DELETE PHASE1 TEST USERS') {
    console.log('Cancelled. No test users were deleted.');
    process.exitCode = 0;
  } else {
    const admin = createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
    for (const [role, id] of [['MANAGER', managerId], ['EMPLOYEE', employeeId]]) {
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) throw new Error(`Could not delete ${role} test user: ${error.message}`);
    }
    console.log('Temporary Phase 1 test users were deleted.');
  }
} finally {
  rl.close();
}
