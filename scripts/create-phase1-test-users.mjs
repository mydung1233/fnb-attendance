import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceRoleKey) {
  throw new Error('Required environment variables are missing: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
}

const admin = createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

function askHidden(question) {
  if (!input.isTTY || !output.isTTY || typeof input.setRawMode !== 'function') {
    throw new Error('A real interactive PowerShell terminal is required for hidden password input.');
  }
  return new Promise((resolve, reject) => {
    output.write(question);
    input.setRawMode(true);
    input.resume();
    let value = '';
    const cleanup = () => {
      input.setRawMode(false);
      input.pause();
      input.removeListener('data', onData);
      output.write('\n');
    };
    const onData = (chunk) => {
      const key = chunk.toString('utf8');
      if (key === '\u0003') {
        cleanup();
        reject(new Error('Password entry cancelled.'));
      } else if (key === '\r' || key === '\n') {
        cleanup();
        resolve(value);
      } else if (key === '\u0008' || key === '\u007f') {
        value = value.slice(0, -1);
      } else if (!key.startsWith('\u001b')) {
        value += key;
      }
    };
    input.on('data', onData);
  });
}

let rl;
try {
  rl = createInterface({ input, output });
  const managerEmail = (await rl.question('Temporary MANAGER email: ')).trim();
  const employeeEmail = (await rl.question('Temporary EMPLOYEE email: ')).trim();
  if (!managerEmail || !employeeEmail || managerEmail.toLowerCase() === employeeEmail.toLowerCase()) {
    throw new Error('Provide two different non-empty test emails.');
  }
  rl.close();
  rl = undefined;

  const managerPassword = await askHidden('Temporary MANAGER password (hidden): ');
  const employeePassword = await askHidden('Temporary EMPLOYEE password (hidden): ');
  if (managerPassword.length < 12 || employeePassword.length < 12) {
    throw new Error('Test passwords must contain at least 12 characters.');
  }

  rl = createInterface({ input, output });
  const confirmation = await rl.question('Type CREATE PHASE1 TEST USERS to confirm account creation: ');
  if (confirmation !== 'CREATE PHASE1 TEST USERS') {
    console.log('Cancelled. No test users were created.');
    process.exitCode = 0;
  } else {
    const created = [];
    for (const account of [
      { email: managerEmail, password: managerPassword, role: 'MANAGER', fullName: 'Phase 1 Test Manager' },
      { email: employeeEmail, password: employeePassword, role: 'EMPLOYEE', fullName: 'Phase 1 Test Employee' },
    ]) {
      const { data, error } = await admin.auth.admin.createUser({
        email: account.email,
        password: account.password,
        email_confirm: true,
        user_metadata: { full_name: account.fullName },
      });
      if (error) throw new Error(`Could not create ${account.role} test user: ${error.message}`);
      if (!data.user?.id) throw new Error(`Supabase did not return a UID for the ${account.role} test user.`);
      const { error: profileError } = await admin
        .from('profiles')
        .update({ full_name: account.fullName, role: account.role })
        .eq('id', data.user.id);
      if (profileError) throw profileError;
      created.push({ role: account.role, id: data.user.id });
    }
    console.log(`Created ${created.length} temporary Phase 1 test users. No passwords were printed.`);
    for (const account of created) console.log(`${account.role} UID: ${account.id}`);
  }
} finally {
  rl?.close();
}
