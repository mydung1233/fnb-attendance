import { createClient } from '@supabase/supabase-js';

const roles = [
  ['ADMIN', 'RLS_ADMIN_EMAIL', 'RLS_ADMIN_PASSWORD'],
  ['MANAGER', 'RLS_MANAGER_EMAIL', 'RLS_MANAGER_PASSWORD'],
  ['EMPLOYEE', 'RLS_EMPLOYEE_EMAIL', 'RLS_EMPLOYEE_PASSWORD'],
];

function authFailure(role, error) {
  const status = Number.isInteger(error?.status) ? `status ${error.status}` : 'unknown status';
  const reason = error?.code === 'invalid_credentials' || error?.status === 400
    ? 'credentials rejected'
    : 'authentication request failed';
  const code = error?.code ?? 'unknown';
  return new Error(`${role}: ${reason} (Auth code ${code}, ${status}).`);
}

function validateEnvironment(environment) {
  const url = environment.EXPO_PUBLIC_SUPABASE_URL;
  const key = environment.EXPO_PUBLIC_SUPABASE_KEY;
  if (!url || !key) throw new Error('Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_KEY.');
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('EXPO_PUBLIC_SUPABASE_URL is not a valid URL.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) {
    throw new Error('EXPO_PUBLIC_SUPABASE_URL must use http or https and include a host.');
  }
  const keyMarker = key.toLowerCase();
  if (keyMarker.includes('service_role') || keyMarker.startsWith('sb_secret_')) {
    throw new Error('EXPO_PUBLIC_SUPABASE_KEY must be a publishable/anon key, not a service key.');
  }
  for (const [role, emailName, passwordName] of roles) {
    const email = environment[emailName];
    const password = environment[passwordName];
    if (!email || !password) throw new Error(`${role}: missing ${emailName} or ${passwordName}.`);
    if (!email.includes('@')) throw new Error(`${role}: ${emailName} is not a valid email format.`);
  }
  return { url, key, keyLength: key.length };
}

async function runPreflight(environment = process.env) {
  const { url, key, keyLength } = validateEnvironment(environment);
  console.log(`Preflight: Supabase URL format valid; publishable key present (length ${keyLength}).`);
  try {
    const response = await fetch(`${url.replace(/\/$/, '')}/auth/v1/settings`, { headers: { apikey: key } });
    if (!response.ok) throw new Error(`status ${response.status}`);
  } catch (error) {
    const detail = /^status \d+$/.test(error?.message ?? '') ? error.message : 'network error';
    throw new Error(`Supabase Auth connectivity check failed (${detail}).`);
  }
  console.log('Preflight: Supabase Auth connectivity check passed.');

  for (const [role, emailName, passwordName] of roles) {
    const client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    try {
      let data;
      try {
        const result = await client.auth.signInWithPassword({
          email: environment[emailName],
          password: environment[passwordName],
        });
        data = result.data;
        if (result.error || !data.session) throw result.error ?? new Error('no session returned');
      } catch (error) {
        throw authFailure(role, error);
      }
      const profile = await client.from('profiles').select('id, role').eq('id', data.session.user.id).single();
      if (profile.error || !profile.data) throw new Error('profile query failed');
      if (profile.data.id !== data.session.user.id) throw new Error('profile UID mismatch');
      if (profile.data.role !== role) throw new Error(`profile role mismatch (expected ${role})`);
      console.log(`Preflight: ${role} sign-in, matching UID, and role verification passed.`);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith(`${role}:`)) throw error;
      if (error?.status || error?.code) throw authFailure(role, error);
      throw new Error(`${role}: profile/session verification failed.`);
    } finally {
      await client.auth.signOut().catch(() => undefined);
    }
  }
  console.log('Preflight passed: all three role credentials are ready for live RLS tests.');
}

export { runPreflight, validateEnvironment };
