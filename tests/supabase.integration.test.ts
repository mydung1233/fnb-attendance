import { createClient } from '@supabase/supabase-js';

function loadLocalEnv() {
  if (process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_KEY) return;
  const fs = require('fs') as typeof import('fs');
  const text = fs.readFileSync('.env.local', 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const index = line.indexOf('=');
    if (index > 0 && !line.trimStart().startsWith('#')) process.env[line.slice(0, index).trim()] ??= line.slice(index + 1).trim();
  }
}

const enabled = process.env.RUN_SUPABASE_INTEGRATION_TESTS === '1';

if (!enabled) {
  describe.skip('Supabase Authentication and profile integration', () => {
    test('enable with RUN_SUPABASE_INTEGRATION_TESTS=1', () => undefined);
  });
} else {
  const email = process.env.AUTH_TEST_EMAIL;
  const password = process.env.AUTH_TEST_PASSWORD;
  if (!email || !password) throw new Error('Set AUTH_TEST_EMAIL and AUTH_TEST_PASSWORD for integration tests.');
  loadLocalEnv();
  const client = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.EXPO_PUBLIC_SUPABASE_KEY!, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });

  afterAll(async () => { await client.auth.signOut(); });

  test('signs in, reads the authenticated profile, and signs out', async () => {
    const signIn = await client.auth.signInWithPassword({ email, password });
    expect(signIn.error).toBeNull();
    const user = signIn.data.user;
    expect(user).not.toBeNull();
    if (!user) throw new Error('Supabase did not return a user after sign-in.');
    expect(signIn.data.session?.user.email?.toLowerCase()).toBe(email.toLowerCase());

    const session = await client.auth.getSession();
    expect(session.data.session?.user.id).toBe(user.id);

    const profile = await client.from('profiles').select('id, role').eq('id', user.id).single();
    expect(profile.error).toBeNull();
    expect(profile.data).toEqual({ id: user.id, role: 'ADMIN' });

    const signedOut = await client.auth.signOut();
    expect(signedOut.error).toBeNull();
    const afterSignOut = await client.auth.getSession();
    expect(afterSignOut.data.session).toBeNull();
  });
}
