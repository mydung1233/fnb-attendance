import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import credentialLogic from '../scripts/phase2-credential-logic.cjs';

describe('Phase 2 recovery early-validation lifecycle', () => {
  test('uses PHASE2_ADMIN_PASSWORD exactly as supplied without trimming', () => {
    const password = '  Password-with-spaces!  ';
    expect(credentialLogic.getEnvironmentPassword('PHASE2_ADMIN_PASSWORD', { PHASE2_ADMIN_PASSWORD: password })).toBe(password);
    expect(credentialLogic.getEnvironmentPassword('PHASE2_ADMIN_PASSWORD', {})).toBeNull();
  });

  test('formats Auth code and status without exposing the error message', () => {
    expect(credentialLogic.formatAuthFailure({ code: 'invalid_credentials', status: 400, message: 'secret detail' })).toBe('code=invalid_credentials, status=400');
  });

  test('fails invalid manifest before creating readline or raw-mode state', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'phase2-recovery-'));
    const manifestPath = path.join(directory, 'manifest.json');
    writeFileSync(manifestPath, JSON.stringify({ projectRef: 'wrong-project' }));
    try {
      const result = spawnSync(process.execPath, ['scripts/recover-phase2-live-test.mjs'], {
        cwd: process.cwd(),
        encoding: 'utf8',
        env: {
          ...process.env,
          PHASE2_FIXTURE_MANIFEST: manifestPath,
          SUPABASE_URL: 'https://bxsnyhzcewnzkpcvumlo.supabase.co',
          EXPO_PUBLIC_SUPABASE_URL: 'https://bxsnyhzcewnzkpcvumlo.supabase.co',
          EXPO_PUBLIC_SUPABASE_KEY: 'publishable-test-key',
          SUPABASE_SERVICE_ROLE_KEY: 'service-role-test-key',
        },
        input: '',
      });
      const output = `${result.stdout}\n${result.stderr}`;
      expect(result.status).toBe(1);
      expect(output).toContain('Manifest validation failed');
      expect(output).not.toContain('Type RESET AND TEST PHASE2 FIXTURES');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test('keeps readline initialization after remote branch validation', () => {
    const source = readFileSync('scripts/recover-phase2-live-test.mjs', 'utf8');
    expect(source.indexOf('validateBranchMarkers')).toBeLessThan(source.indexOf('readline.createInterface'));
    expect(source).not.toContain("process.once('exit'");
    expect(source).toContain('if (rl) rl.close();');
  });
});
