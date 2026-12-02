import { readFile } from 'node:fs/promises';
import dns from 'node:dns/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import environment from './phase2-environment.cjs';
import network from './phase2-network.cjs';
import validation from './phase2-fixture-validation.cjs';
import safety from './phase2-safety.cjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = process.env.PHASE2_FIXTURE_MANIFEST ?? path.join(root, '.phase2-test-fixture-manifest.json');
const projectRef = process.env.PHASE2_STAGING_PROJECT_REF ?? 'bxsnyhzcewnzkpcvumlo';
const tag = process.env.PHASE2_FIXTURE_TAG ?? 'EBC7B69D8C1B';

function fail(stage, message) { throw new Error(`${stage} [${message}]`); }
function safeError(error) { return error?.code ?? error?.status ?? network.classifyNetworkError(error); }
function logDiagnostic(stage, status, code, requestId) {
  console.error(JSON.stringify({ stage, status, code, requestId }));
}

async function readOnlyRequest(url, key, resource, query, stage) {
  let response;
  try {
    response = await network.supabaseRestGet(fetch, url, key, resource, query);
  } catch (error) {
    const code = network.classifyNetworkError(error);
    logDiagnostic(stage, 'none', code, 'none');
    fail(stage, `${code}:${error?.cause?.code ?? error?.code ?? 'unknown'}`);
  }
  if (!response.ok) {
    const code = network.classifyHttpStatus(response.status);
    logDiagnostic(stage, response.status, code, network.getRequestId(response));
    fail(stage, code);
  }
  return response.json();
}

async function main() {
  const values = environment.requireBusinessAcceptanceEnvironment();
  safety.assertStagingTarget(values.url, 'Phase 2 preflight');
  const secretIssue = environment.validateServiceRoleSecretKey(values.serviceKey);
  if (secretIssue) fail('SECRET_KEY', secretIssue);
  const passwordIssue = environment.validateTemporaryPassword(values.expoPassword);
  if (passwordIssue) fail('TEMPORARY_PASSWORD', passwordIssue);

  let parsedUrl;
  try { parsedUrl = new URL(values.url); } catch { fail('SUPABASE_URL', 'invalid URL'); }
  if (parsedUrl.protocol !== 'https:') fail('SUPABASE_URL', 'HTTPS is required');
  if (parsedUrl.hostname.split('.')[0] !== projectRef) fail('SUPABASE_URL', 'project ref mismatch');

  let address;
  try { address = await dns.lookup(parsedUrl.hostname); } catch (error) { fail('DNS', `${network.classifyNetworkError(error)}:${safeError(error)}`); }
  if (!address?.address) fail('DNS', 'no address returned');

 
  const client = createClient(values.url, values.publishableKey, {
    auth: { persistSession: false }
  });

  // Authenticate with the existing ADMIN account.
  const { error: adminAuthError } =
    await client.auth.signInWithPassword({
      email: 'admin@gmail.com',
      password: values.adminPassword
    });

  if (adminAuthError) {
    fail(
      'ADMIN_AUTH',
      `${network.classifyAuthError(adminAuthError)}:${adminAuthError.code ?? adminAuthError.status ?? 'unknown'}`
    );
  }

  // Verify Publishable Key through an authenticated ADMIN session.
  const { data: publishableRows, error: publishableError } =
    await client
      .from('branches')
      .select('id')
      .limit(1);

  if (publishableError) {
    await client.auth.signOut();
    fail(
      'PUBLISHABLE_KEY_BRANCHES',
      `${publishableError.code ?? 'QUERY_ERROR'}`
    );
  }

  if (!Array.isArray(publishableRows)) {
    await client.auth.signOut();
    fail('PUBLISHABLE_KEY_BRANCHES', 'unexpected response');
  }

  await client.auth.signOut();

  console.log('PUBLISHABLE_KEY_ADMIN_SESSION: PASS');

  // Verify service-role Secret Key independently.
  const serviceRows = await readOnlyRequest(
    values.url,
    values.serviceKey,
    'branches',
    'select=id,branch_code,name&limit=1',
    'SERVICE_SECRET_BRANCHES'
  );

  if (!Array.isArray(serviceRows)) {
    fail('READ_ONLY_API', 'unexpected response');
  }


  let manifest;
  try { manifest = JSON.parse(await readFile(manifestPath, 'utf8')); } catch { fail('MANIFEST', 'cannot read existing manifest'); }
  const manifestCheck = validation.validateManifest(manifest, projectRef);
  if (!manifestCheck.ok || manifest.tag !== tag) fail('MANIFEST', `required tag ${tag} is missing or mismatched`);
  const markerRows = await readOnlyRequest(values.url, values.serviceKey, 'branches', `select=id,branch_code,name&id=in.(${manifest.branches.map((branch) => branch.id).join(',')})`, 'SERVICE_SECRET_BRANCHES');
  const markerCheck = validation.validateBranchMarkers(manifest, markerRows, null);
  if (!markerCheck.ok) fail('MARKER', 'existing branch markers do not match manifest');

  const smokeEnv = { ...process.env, RUN_SUPABASE_PHASE2_TESTS: '0' };
  delete smokeEnv.SUPABASE_SERVICE_ROLE_KEY;
  delete smokeEnv.PHASE2_ADMIN_PASSWORD;
  delete smokeEnv.PHASE2_EXPO_PASSWORD;
  
const jestCli = path.join(
  root,
  'node_modules',
  'jest',
  'bin',
  'jest.js'
);

const smoke = spawnSync(
  process.execPath,
  [
    jestCli,
    '--config',
    'jest.phase2.integration.config.js',
    'tests/supabase.phase2.integration.test.ts',
    '--runInBand'
  ],
  {
    cwd: root,
    env: smokeEnv,
    encoding: 'utf8',
    windowsHide: true
  }
);

if (smoke.error) {
  fail('JEST_SMOKE', `SPAWN_ERROR:${smoke.error.code ?? 'UNKNOWN'}`);
}

if (smoke.status !== 0) {
  console.error(smoke.stderr);
  fail('JEST_SMOKE', `exit_${smoke.status}`);
}

  if (smoke.error) fail('JEST_SMOKE', network.classifyNetworkError(smoke.error));
  if (smoke.status !== 0) fail('JEST_SMOKE', `exit_${smoke.status}`);
  console.log('PHASE 2 FINAL PREFLIGHT: PASS');
}

main().catch((error) => { console.error(`Phase 2 preflight stopped: ${error.message}`); process.exitCode = 1; });
