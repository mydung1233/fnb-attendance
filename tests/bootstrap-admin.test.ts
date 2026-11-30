const { assertExistingUserConfirmation, findExactUser, isEmailExistsError } = require('../scripts/bootstrap-admin-logic.cjs');

describe('Admin bootstrap existing-user safety', () => {
  test('resolves an existing exact-email user without calling createUser', async () => {
    const createUser = jest.fn();
    const admin = { auth: { admin: { listUsers: jest.fn().mockResolvedValue({ data: { users: [{ id: 'uid-admin', email: 'Admin@Example.com' }] }, error: null }), createUser } } };
    const user = await findExactUser(admin, ' admin@example.com ');
    expect(user).toEqual({ id: 'uid-admin', email: 'Admin@Example.com' });
    expect(createUser).not.toHaveBeenCalled();
    expect(() => assertExistingUserConfirmation(user, 'admin@example.com', 'uid-admin', 'YES')).not.toThrow();
  });

  test('requires the exact UID and explicit confirmation on every rerun', () => {
    const user = { id: 'uid-admin', email: 'admin@example.com' };
    expect(() => assertExistingUserConfirmation(user, user.email, 'wrong-uid', 'YES')).toThrow(/exact UID/);
    expect(() => assertExistingUserConfirmation(user, user.email, user.id, 'NO')).toThrow(/exact UID/);
    expect(() => assertExistingUserConfirmation(user, user.email, user.id, 'YES')).not.toThrow();
  });

  test('recognizes Supabase email_exists without treating unrelated errors as duplicates', () => {
    expect(isEmailExistsError({ code: 'email_exists', status: 422, message: 'A user with this email address has already been registered' })).toBe(true);
    expect(isEmailExistsError({ code: 'invalid_password', status: 422, message: 'invalid password' })).toBe(false);
  });
});
