function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

async function findExactUser(admin, email) {
  const normalizedEmail = normalizeEmail(email);
  const matches = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    matches.push(...data.users.filter((item) => item.email && normalizeEmail(item.email) === normalizedEmail));
    if (data.users.length < 1000) break;
  }
  if (matches.length > 1) throw new Error('Multiple Authentication users match ADMIN_EMAIL; refusing to choose one.');
  return matches[0];
}

function assertExistingUserConfirmation(user, email, expectedUserId, confirmation) {
  if (!user || !user.id || !user.email || normalizeEmail(user.email) !== normalizeEmail(email)) {
    throw new Error('Resolved Authentication user does not match ADMIN_EMAIL; refusing to elevate a different account.');
  }
  if (expectedUserId !== user.id || confirmation !== 'YES') {
    throw new Error(`Existing user found. To elevate only UID ${user.id}, set ADMIN_EXISTING_USER_ID to that exact UID and ADMIN_CONFIRM_EXISTING_USER=YES. No password was changed.`);
  }
}

function isEmailExistsError(error) {
  return error?.code === 'email_exists' || (error?.status === 422 && /already registered|email.*exist/i.test(error.message ?? ''));
}

module.exports = { assertExistingUserConfirmation, findExactUser, isEmailExistsError, normalizeEmail };
