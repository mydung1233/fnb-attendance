import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { createClient } from '@supabase/supabase-js';

const EXPECTED_EMAIL = 'admin@gmail.com';
const EXPECTED_USER_ID = 'ece4c5bb-b88c-4cf9-b7f4-24b613881bb9';
const EXPECTED_ROLE = 'ADMIN';

const url = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceRoleKey) {
  throw new Error('Required environment variables are missing: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
}

const admin = createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const { data: userData, error: userError } = await admin.auth.admin.getUserById(EXPECTED_USER_ID);
if (userError) throw userError;

const user = userData.user;
if (!user || user.id !== EXPECTED_USER_ID || user.email !== EXPECTED_EMAIL) {
  throw new Error('Safety check failed: the Authentication user does not match the expected Admin account.');
}

const { data: profile, error: profileError } = await admin
  .from('profiles')
  .select('id, role')
  .eq('id', EXPECTED_USER_ID)
  .single();

if (profileError) throw profileError;
if (!profile || profile.id !== EXPECTED_USER_ID || profile.role !== EXPECTED_ROLE) {
  throw new Error('Safety check failed: the profile is not the expected ADMIN profile.');
}

function askHidden(question) {
  if (!input.isTTY || !output.isTTY || typeof input.setRawMode !== 'function') {
    throw new Error('A real interactive PowerShell terminal is required to enter the password safely.');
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
  const password = await askHidden('Nhập mật khẩu Admin mới (tối thiểu 12 ký tự): ');
  const confirmation = await askHidden('Nhập lại mật khẩu Admin mới: ');
  if (password.length < 12) throw new Error('Password must contain at least 12 characters.');
  if (password !== confirmation) throw new Error('Password confirmation does not match.');

  rl = createInterface({ input, output });
  const approval = await rl.question('Gõ chính xác RESET ADMIN PASSWORD để xác nhận đổi mật khẩu: ');
  if (approval !== 'RESET ADMIN PASSWORD') {
    console.log('Cancelled. No password change was made.');
    process.exitCode = 0;
  } else {
    const { error: updateError } = await admin.auth.admin.updateUserById(EXPECTED_USER_ID, { password });
    if (updateError) throw updateError;
    console.log('Admin password was reset successfully.');
  }
} finally {
  rl?.close();
}
