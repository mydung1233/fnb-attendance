import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { createClient } from '@supabase/supabase-js';

const EXPECTED_EMAIL = 'employee@gmail.com';
const EXPECTED_USER_ID = 'c0729628-f70a-4e1d-9239-74bfb2997728';
const EXPECTED_ROLE = 'EMPLOYEE';

const url = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceRoleKey) {
  throw new Error('Required environment variables are missing: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
}

const admin = createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const { data: userData, error: userError } = await admin.auth.admin.getUserById(EXPECTED_USER_ID);
if (userError) throw new Error(`Authentication lookup failed (${userError.status ?? 'unknown status'}).`);

const user = userData.user;
if (!user || user.id !== EXPECTED_USER_ID || user.email !== EXPECTED_EMAIL) {
  throw new Error('Safety check failed: Authentication user UID/email does not match the expected EMPLOYEE account.');
}
if (!user.email_confirmed_at) {
  throw new Error('Safety check failed: the EMPLOYEE email is not confirmed. No password change was made.');
}

const { data: profile, error: profileError } = await admin
  .from('profiles')
  .select('id, role')
  .eq('id', EXPECTED_USER_ID)
  .single();
if (profileError) throw new Error(`Profile lookup failed (${profileError.code ?? 'unknown code'}).`);
if (!profile || profile.id !== EXPECTED_USER_ID || profile.role !== EXPECTED_ROLE) {
  throw new Error('Safety check failed: the profile is not the expected EMPLOYEE profile.');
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
      for (const key of chunk.toString('utf8')) {
        if (key === '\u0003') {
          cleanup();
          reject(new Error('Password entry cancelled.'));
          return;
        }
        if (key === '\r' || key === '\n') {
          cleanup();
          resolve(value);
          return;
        }
        if (key === '\u0008' || key === '\u007f') value = value.slice(0, -1);
        else if (key !== '\u001b') value += key;
      }
    };
    input.on('data', onData);
  });
}

let rl;
try {
  const password = await askHidden('Nhập mật khẩu EMPLOYEE mới (tối thiểu 12 ký tự): ');
  const confirmation = await askHidden('Nhập lại mật khẩu EMPLOYEE mới: ');
  if (password.length < 12) throw new Error('Password must contain at least 12 characters.');
  if (password !== confirmation) throw new Error('Password confirmation does not match.');

  rl = createInterface({ input, output });
  const approval = await rl.question('Gõ chính xác RESET EMPLOYEE PASSWORD để xác nhận đổi mật khẩu: ');
  if (approval !== 'RESET EMPLOYEE PASSWORD') {
    console.log('Cancelled. No password change was made.');
  } else {
    const { error: updateError } = await admin.auth.admin.updateUserById(EXPECTED_USER_ID, { password });
    if (updateError) throw new Error(`Password update failed (${updateError.status ?? 'unknown status'}).`);
    console.log('EMPLOYEE password was reset successfully. UID, email, role, and profile were unchanged.');
  }
} finally {
  rl?.close();
}
