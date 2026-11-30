import { createClient } from '@supabase/supabase-js';
import logic from './bootstrap-admin-logic.cjs';

const { assertExistingUserConfirmation, findExactUser, isEmailExistsError } = logic;

const url = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;
const fullName = process.env.ADMIN_FULL_NAME ?? 'System Administrator';
if (!url || !serviceRoleKey || !email) throw new Error('Required: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ADMIN_EMAIL');
const admin = createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
let user = await findExactUser(admin, email);
if (user) {
  assertExistingUserConfirmation(user, email, process.env.ADMIN_EXISTING_USER_ID, process.env.ADMIN_CONFIRM_EXISTING_USER);
} else {
  if (!password) throw new Error('ADMIN_PASSWORD is required only when creating a new user.');
  if (password.length < 12) throw new Error('ADMIN_PASSWORD must be at least 12 characters when creating a new user. Enter it locally; never send it in chat.');
  const { data: userData, error: userError } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } });
  if (userError) {
    if (!isEmailExistsError(userError)) throw userError;
    user = await findExactUser(admin, email);
    if (!user) throw new Error('Authentication reported email_exists, but the exact user could not be resolved.');
    assertExistingUserConfirmation(user, email, process.env.ADMIN_EXISTING_USER_ID, process.env.ADMIN_CONFIRM_EXISTING_USER);
  } else {
    user = userData.user;
  }
}
if (!user) throw new Error('Admin user could not be resolved');
const { error: profileError } = await admin.from('profiles').upsert({ id: user.id, full_name: fullName, role: 'ADMIN' });
if (profileError) throw profileError;
const { data: profile, error: verifyError } = await admin.from('profiles').select('id, full_name, role').eq('id', user.id).single();
if (verifyError) throw verifyError;
if (profile.role !== 'ADMIN') throw new Error('Profile verification failed: role is not ADMIN');
console.log('Admin bootstrap and profile verification completed.');
