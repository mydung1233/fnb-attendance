import { readFileSync } from 'node:fs';

const migration = readFileSync('supabase/migrations/202612010002_phase2_branch_employee_management.sql', 'utf8');
const serviceRoleMigration = readFileSync('supabase/migrations/202612010003_phase2_fix_service_role_grants.sql', 'utf8');
const inactiveBranchMigration = readFileSync('supabase/migrations/202612010004_phase2_inactive_branch_directory_guard.sql', 'utf8');
const edgeFunction = readFileSync('supabase/functions/admin-create-employee/index.ts', 'utf8');
const automatedRunner = readFileSync('scripts/run-phase2-automated-test.mjs', 'utf8');
const recoveryRunner = readFileSync('scripts/recover-phase2-live-test.mjs', 'utf8');
const businessRunner = readFileSync('scripts/run-phase2-business-acceptance.mjs', 'utf8');
const businessCleanup = readFileSync('scripts/cleanup-phase2-business-acceptance.mjs', 'utf8');
const expoPasswordPrep = readFileSync('scripts/prepare-phase2-expo-password.mjs', 'utf8');
const finalAcceptanceWrapper = readFileSync('scripts/run-phase2-final-acceptance.ps1', 'utf8');
const finalPreflight = readFileSync('scripts/phase2-final-preflight.mjs', 'utf8');
const branchesScreen = readFileSync('src/components/branches/BranchListScreen.tsx', 'utf8');
const employeeService = readFileSync('src/phase2/service.ts', 'utf8');
const employeeDetailScreen = readFileSync('src/hrm/EmployeeDetailScreen.tsx', 'utf8');
const phase2Environment = require('../scripts/phase2-environment.cjs');
const phase2Network = require('../scripts/phase2-network.cjs');
const phase2Safety = require('../scripts/phase2-safety.cjs');

describe('Phase 2 security review guardrails', () => {
  test('keeps the one-current-assignment invariant and serializes transfers', () => {
    expect(migration).toContain('branch_assignments_one_current_per_user');
    expect(migration).toContain('pg_advisory_xact_lock');
    expect(migration).toContain('admin_assign_user_to_branch');
  });

  test('keeps duplicate and inactive-data constraints explicit in the applied schema', () => {
    expect(migration).toContain('create unique index branches_code_unique');
    expect(migration).toContain('create unique index employees_code_unique');
    expect(migration).toContain('constraint branches_latitude_valid');
    expect(migration).toContain('constraint branches_longitude_valid');
    expect(migration).toContain('constraint branches_radius_valid');
    expect(migration).toContain('and is_active');
    expect(migration).toContain('and (active_filter is null or e.is_active = active_filter)');
  });

  test('guards security-definer directory scope against inactive branches', () => {
    expect(inactiveBranchMigration).toContain('join public.branches branch');
    expect(inactiveBranchMigration).toContain('and branch.is_active');
    expect(inactiveBranchMigration).toContain('create or replace function public.has_manager_scope');
    expect(inactiveBranchMigration).toContain('create or replace function public.list_employee_directory');
    expect(inactiveBranchMigration).toContain('join public.branches manager_branch');
    expect(inactiveBranchMigration).toContain('and manager_branch.is_active');
  });

  test('keeps the branch list inaccessible to EMPLOYEE navigation', () => {
    expect(branchesScreen).toContain("<ProtectedScreen roles={['ADMIN', 'MANAGER']}>");
  });

  test('exposes employee edit/deactivation only through the ADMIN detail flow', () => {
    expect(employeeService).toContain('export async function updateEmployee');
    expect(employeeService).toContain('requested_is_active: input.is_active');
    expect(employeeDetailScreen).toContain("<ProtectedScreen roles={['ADMIN', 'MANAGER', 'EMPLOYEE']}>");
    expect(employeeDetailScreen).toContain("profile?.role === 'ADMIN'");
    expect(employeeDetailScreen).toContain('updateEmployee(employee.user_id');
  });

  test('does not expose policy-only helpers as client-callable RPCs', () => {
    expect(migration).toContain('grant execute on function public.has_active_branch_assignment(uuid, uuid) to authenticated;');
    expect(migration).toContain('grant execute on function public.has_manager_scope(uuid, uuid) to authenticated;');
    expect(migration).toContain('requested_user_id = auth.uid()');
    expect(migration).toContain('requested_manager_id = auth.uid()');
    expect(migration).toContain('grant execute on function public.admin_create_employee_record');
    expect(migration).toContain('to service_role;');
  });

  test('requires JWT identity and database ADMIN verification in the Edge Function', () => {
    expect(edgeFunction).toContain('admin.auth.getUser(token)');
    expect(edgeFunction).toContain("callerProfile?.role !== 'ADMIN'");
    expect(edgeFunction).toContain("requested_role: input.role");
    expect(edgeFunction).toContain('admin_create_employee_record');
    expect(edgeFunction).not.toContain('SUPABASE_SERVICE_ROLE_KEY` in the mobile');
  });

  test('automated fixture runner is project-bound and does not use service-role impersonation', () => {
    expect(automatedRunner).toContain('PHASE2_STAGING_PROJECT_REF');
    expect(automatedRunner).toContain("CREATE AND TEST PHASE2 FIXTURES");
    expect(automatedRunner).toContain(".phase2-test-fixture-manifest.json");
    expect(automatedRunner).toContain('createPhase2Fixtures');
    expect(automatedRunner).toContain('runPhase2LiveTests');
    expect(automatedRunner).toContain('smokePhase2Jest');
    expect(automatedRunner).toContain('no fixture creation was attempted');
    expect(automatedRunner).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
  });

  test('grants only recovery, cleanup, and server-function table privileges to service_role', () => {
    expect(serviceRoleMigration).toContain('grant select, insert, update on table public.profiles to service_role;');
    expect(serviceRoleMigration).toContain('grant select, delete on table public.branches to service_role;');
    expect(serviceRoleMigration).toContain('grant select on table public.employees to service_role;');
    expect(serviceRoleMigration).toContain('grant select, delete on table public.branch_assignments to service_role;');
    expect(serviceRoleMigration).not.toContain('grant all');
    expect(serviceRoleMigration).not.toContain(' to anon');
    expect(serviceRoleMigration).not.toContain(' to authenticated');
  });

  test('uses the Windows environment password path and keeps server secrets out of Jest', () => {
    expect(recoveryRunner).toContain("getEnvironmentPassword('PHASE2_ADMIN_PASSWORD')");
    expect(recoveryRunner).toContain('formatAuthFailure(adminSignInError)');
    expect(automatedRunner).toContain("getEnvironmentPassword('PHASE2_ADMIN_PASSWORD')");
    expect(automatedRunner).toContain('formatAuthFailure(signInError)');
  });

  test('keeps the enhanced live acceptance assertions in the existing fixture suite', () => {
    const liveSuite = readFileSync('tests/supabase.phase2.integration.test.ts', 'utf8');
    expect(liveSuite).toContain('non-admin mutation attempts are rejected');
    expect(liveSuite).toContain('restored?.branch_id');
    expect(liveSuite).toContain('PHASE2_BRANCH_A_ID');
    expect(liveSuite).toContain('history');
    expect(liveSuite).toContain('toBeGreaterThanOrEqual(1)');
  });

  test('prepares marker-bound business acceptance writes and exact cleanup without logging credentials', () => {
    expect(businessRunner).toContain("process.env.PHASE2_FIXTURE_TAG ?? 'EBC7B69D8C1B'");
    expect(businessRunner).toContain('const marker = `P2-ACCEPT-${tag}`;');
    expect(businessRunner).toContain('RUN PHASE2 BUSINESS ACCEPTANCE WRITES');
    expect(businessRunner).toContain('requireBusinessAcceptanceEnvironment');
    expect(finalAcceptanceWrapper).toContain('node --env-file=.env.local scripts/recover-phase2-live-test.mjs');
    expect(finalAcceptanceWrapper).toContain("$serviceKeyFromClipboard = (Get-Clipboard -Raw).Trim()");
    expect(finalAcceptanceWrapper).toContain('$env:SUPABASE_SERVICE_ROLE_KEY = $serviceKeyFromClipboard');
    expect(finalAcceptanceWrapper).toContain('node --env-file=.env.local scripts/phase2-final-preflight.mjs');
    expect(finalAcceptanceWrapper).toContain('node --env-file=.env.local scripts/prepare-phase2-expo-password.mjs');
    expect(finalAcceptanceWrapper).toContain('node --env-file=.env.local scripts/run-phase2-business-acceptance.mjs');
    expect(finalAcceptanceWrapper).toContain('Remove-Item Env:PHASE2_ADMIN_PASSWORD, Env:SUPABASE_SERVICE_ROLE_KEY, Env:PHASE2_EXPO_PASSWORD');
    expect(finalPreflight).toContain('validateServiceRoleSecretKey');
    expect(finalPreflight).toContain('validateTemporaryPassword');
    expect(finalPreflight).toContain('RUN_SUPABASE_PHASE2_TESTS: \'0\'');
    expect(finalPreflight).toContain("'PUBLISHABLE_KEY_BRANCHES'");
    expect(finalPreflight).toContain("'SERVICE_SECRET_BRANCHES'");
    expect(businessRunner).toContain('await saveAcceptanceManifest');
    expect(businessRunner).not.toContain('console.log(temporaryPassword');
	expect(businessCleanup).toContain(
  'DELETE PHASE2 BUSINESS ACCEPTANCE DATA'
);

expect(businessCleanup).toContain(
  "profile?.role !== 'EMPLOYEE'"
);

expect(businessCleanup).toContain(
  'Target must be an existing EMPLOYEE'
);

expect(businessCleanup).toContain(
  'Supabase project URL mismatch'
);

expect(businessCleanup).toContain(
  'Assignment references an unexpected branch'
);

expect(businessCleanup).toContain(
  'Post-cleanup verification failed'
);
    expect(expoPasswordPrep).toContain('const tag = \'EBC7B69D8C1B\';');
    expect(expoPasswordPrep).toContain('SET PHASE2 EXPO PASSWORD ${tag}');
    expect(expoPasswordPrep).not.toContain('console.log(temporaryPassword');
  });

  test('resolves the Expo URL from the existing public environment and reports only missing names', () => {
    const values = phase2Environment.requireBusinessAcceptanceEnvironment({
      EXPO_PUBLIC_SUPABASE_URL: 'https://bxsnyhzcewnzkpcvumlo.supabase.co',
      EXPO_PUBLIC_SUPABASE_KEY: 'publishable-test-key',
      SUPABASE_SERVICE_ROLE_KEY: 'service-test-key',
      PHASE2_ADMIN_PASSWORD: 'admin-test-password',
      PHASE2_EXPO_PASSWORD: 'fixture-test-password',
    });
    expect(values.url).toBe('https://bxsnyhzcewnzkpcvumlo.supabase.co');
    expect(() => phase2Environment.requireBusinessAcceptanceEnvironment({
      EXPO_PUBLIC_SUPABASE_URL: 'https://bxsnyhzcewnzkpcvumlo.supabase.co',
      EXPO_PUBLIC_SUPABASE_KEY: 'publishable-test-key',
      PHASE2_ADMIN_PASSWORD: 'admin-test-password',
    })).toThrow('Missing required environment variables: SUPABASE_SERVICE_ROLE_KEY, PHASE2_EXPO_PASSWORD. Values are not displayed.');
  });

  test('validates variable-length Secret Keys and temporary password policy without transformation', () => {
    expect(phase2Environment.validateServiceRoleSecretKey(`sb_secret_${'x'.repeat(20)}`)).toBeNull();
    expect(phase2Environment.validateServiceRoleSecretKey(`sb_secret_${'x'.repeat(19)}`)).toBe('invalid length');
    expect(phase2Environment.validateServiceRoleSecretKey(`sb_secret_${'x'.repeat(20)} `)).toBe('contains whitespace');
    expect(phase2Environment.validateServiceRoleSecretKey(`service_role_${'x'.repeat(30)}`)).toBe('invalid prefix');
    expect(phase2Environment.validateTemporaryPassword('Valid-Temp-Password-9')).toBeNull();
    expect(phase2Environment.validateTemporaryPassword('short1!')).toBe('invalid length');
    expect(phase2Environment.validateTemporaryPassword('PasswordOnlyLong')).toBe('must contain at least three character categories');
  });

  test('classifies network, TLS, API-key, permission, and authentication failures without details', () => {
    expect(phase2Network.classifyNetworkError({ cause: { code: 'ENOTFOUND' } })).toBe('DNS_ERROR');
    expect(phase2Network.classifyNetworkError({ cause: { code: 'CERT_HAS_EXPIRED' } })).toBe('TLS_ERROR');
    expect(phase2Network.classifyNetworkError({ cause: { code: 'ECONNRESET' } })).toBe('NETWORK_ERROR');
    expect(phase2Network.classifyHttpStatus(401)).toBe('INVALID_API_KEY');
    expect(phase2Network.classifyHttpStatus(403)).toBe('PERMISSION_DENIED');
    expect(phase2Network.getRequestId({ headers: new Headers({ 'x-request-id': 'req-123' }) })).toBe('req-123');
    expect(phase2Network.getRequestId({ headers: new Headers({ 'x-request-id': 'secret body' }) })).toBe('redacted');
    expect(phase2Network.classifyAuthError({ code: 'invalid_credentials', status: 400, message: 'secret' })).toBe('AUTHENTICATION_ERROR');
  });

  test('fails closed for the known production project and permits only explicitly named staging', () => {
    expect(() => phase2Safety.assertStagingTarget(
      'https://bxsnyhzcewnzkpcvumlo.supabase.co',
      'fixture creation',
      { PHASE2_TARGET_ENV: 'staging', PHASE2_STAGING_PROJECT_REF: 'bxsnyhzcewnzkpcvumlo' },
    )).toThrow('configured Supabase project is production');
    expect(() => phase2Safety.assertStagingTarget(
      'https://staging-ref.supabase.co',
      'fixture creation',
      { PHASE2_TARGET_ENV: 'staging', PHASE2_STAGING_PROJECT_REF: 'other-ref' },
    )).toThrow('must exactly match');
    expect(phase2Safety.assertStagingTarget(
      'https://staging-ref.supabase.co',
      'fixture creation',
      { PHASE2_TARGET_ENV: 'staging', PHASE2_STAGING_PROJECT_REF: 'staging-ref' },
    )).toBe('staging-ref');
  });

  test('reproduces the successful Secret Key HTTP 200 root request without a Bearer header', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    const response = await phase2Network.supabaseRestGet(fetchMock, 'https://bxsnyhzcewnzkpcvumlo.supabase.co', 'sb_secret_test-value', '');
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://bxsnyhzcewnzkpcvumlo.supabase.co/rest/v1/',
      { headers: { apikey: 'sb_secret_test-value', Accept: 'application/openapi+json' } },
    );
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });

  test('reproduces the successful branches query request with the query preserved', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [{ id: 'branch-a' }] });
    const response = await phase2Network.supabaseRestGet(
      fetchMock,
      'https://bxsnyhzcewnzkpcvumlo.supabase.co',
      'sb_secret_test-value',
      'branches',
      'select=id&limit=1',
    );
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://bxsnyhzcewnzkpcvumlo.supabase.co/rest/v1/branches?select=id&limit=1',
      { headers: { apikey: 'sb_secret_test-value', Accept: 'application/json' } },
    );
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });

  test('diagnoses publishable and service branch requests independently for HTTP 200 and 401', async () => {
    const publishableFetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [{ id: 'branch-a' }] });
    const serviceFetch = jest.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ secret: 'must not be read' }) });
    await expect(phase2Network.supabaseRestGet(
      publishableFetch,
      'https://bxsnyhzcewnzkpcvumlo.supabase.co',
      'sb_publishable_test',
      'branches',
      'select=id&limit=1',
    )).resolves.toMatchObject({ status: 200 });
    await expect(phase2Network.supabaseRestGet(
      serviceFetch,
      'https://bxsnyhzcewnzkpcvumlo.supabase.co',
      'sb_secret_test-value',
      'branches',
      'select=id&limit=1',
    )).resolves.toMatchObject({ status: 401 });
    expect(publishableFetch.mock.calls[0][1].headers.apikey).toBe('sb_publishable_test');
    expect(serviceFetch.mock.calls[0][1].headers.apikey).toBe('sb_secret_test-value');
    expect(publishableFetch.mock.calls[0][1].headers.Authorization).toBeUndefined();
    expect(serviceFetch.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });
});
