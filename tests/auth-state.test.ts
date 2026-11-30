import { authReducer, getAuthRoute, initialAuthState } from '../src/auth/authState';

const session = { user: { id: 'user-1' } } as never;
const profile = { id: 'user-1', full_name: 'Test User', role: 'ADMIN' as const };

describe('Authentication state and navigation regression coverage', () => {
  test('moves to Dashboard after sign-in session and profile are both ready', () => {
    const withSession = authReducer(initialAuthState, { type: 'SESSION_CHANGED', session });
    expect(getAuthRoute(withSession)).toBe('loading');

    const ready = authReducer(withSession, { type: 'PROFILE_LOADED', profile });
    expect(ready.loading).toBe(false);
    expect(getAuthRoute(ready)).toBe('dashboard');
  });

  test('recovers a persisted session only after loading its profile', () => {
    const recovering = authReducer(initialAuthState, { type: 'SESSION_CHANGED', session });
    expect(getAuthRoute(recovering)).toBe('loading');
    const recovered = authReducer(recovering, { type: 'PROFILE_LOADED', profile });
    expect(getAuthRoute(recovered)).toBe('dashboard');
  });

  test('blocks Dashboard when profile loading fails', () => {
    const withSession = authReducer(initialAuthState, { type: 'SESSION_CHANGED', session });
    const failed = authReducer(withSession, { type: 'PROFILE_FAILED', error: 'profile unavailable' });
    expect(failed.session).toBe(session);
    expect(failed.profile).toBeNull();
    expect(failed.profileError).toBe('profile unavailable');
    expect(getAuthRoute(failed)).toBe('login');
  });

  test('clears session and profile on logout', () => {
    const ready = authReducer(
      authReducer(initialAuthState, { type: 'SESSION_CHANGED', session }),
      { type: 'PROFILE_LOADED', profile },
    );
    const signedOut = authReducer(ready, { type: 'SIGNED_OUT' });
    expect(signedOut.session).toBeNull();
    expect(signedOut.profile).toBeNull();
    expect(getAuthRoute(signedOut)).toBe('login');
  });

  test.each(['ADMIN', 'MANAGER', 'EMPLOYEE'] as const)('keeps supported role %s in the authenticated state', (role) => {
    const withSession = authReducer(initialAuthState, { type: 'SESSION_CHANGED', session });
    const ready = authReducer(withSession, { type: 'PROFILE_LOADED', profile: { ...profile, role } });
    expect(getAuthRoute(ready)).toBe('dashboard');
  });
});
