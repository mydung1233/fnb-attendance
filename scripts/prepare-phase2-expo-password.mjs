import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { createClient } from '@supabase/supabase-js';
import environment from './phase2-environment.cjs';
import safety from './phase2-safety.cjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = process.env.PHASE2_FIXTURE_MANIFEST ?? path.join(root, '.phase2-test-fixture-manifest.json');
const tag = 'EBC7B69D8C1B';
const projectRef = process.env.PHASE2_STAGING_PROJECT_REF ?? 'bxsnyhzcewnzkpcvumlo';
const { url, serviceKey, expoPassword: temporaryPassword } = environment.requireExpoPasswordPreparationEnvironment();
safety.assertStagingTarget(url, 'Phase 2 fixture password provisioning');

const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
if (manifest.projectRef !== projectRef || manifest.tag !== tag || !Array.isArray(manifest.accounts) || manifest.accounts.length !== 4) throw new Error('Existing Phase 2 fixture manifest validation failed.');
const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
for (const account of manifest.accounts) {
  const { data, error } = await admin.auth.admin.getUserById(account.userId);
  if (error || data.user?.email?.toLowerCase() !== account.email.toLowerCase()) throw new Error(`Manifest/Auth mismatch for ${account.label}.`);
  if (account.role === 'ADMIN') throw new Error('Refusing to change an ADMIN account.');
}
const rl = readline.createInterface({ input, output });
const answer = await rl.question(`Type SET PHASE2 EXPO PASSWORD ${tag} to continue: `);
rl.close();
if (answer !== `SET PHASE2 EXPO PASSWORD ${tag}`) throw new Error('Exact password-preparation confirmation was not provided.');
for (const account of manifest.accounts) {
  const { error } = await admin.auth.admin.updateUserById(account.userId, { password: temporaryPassword });
  if (error) throw new Error(`Temporary password setup failed for ${account.label}.`);
}
console.log('Temporary password configured for the four non-ADMIN fixture accounts; password was not printed.');
