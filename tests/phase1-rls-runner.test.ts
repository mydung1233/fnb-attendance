const { buildChildEnvironment, consumeHiddenChunk, getJestSpawnSpec } = require('../scripts/phase1-rls-runner-logic.cjs');

describe('Phase 1 RLS runner process launch', () => {
  test('runs Jest through Node directly instead of a Windows .cmd shim', () => {
    const spec = getJestSpawnSpec({ execPath: 'C:/node/node.exe', projectRoot: 'C:/workspace' });
    expect(spec.command).toBe('C:/node/node.exe');
    expect(spec.args[0].replaceAll('\\', '/')).toBe('C:/workspace/node_modules/jest/bin/jest.js');
    expect(spec.args).toContain('--config');
    expect(spec.args.some((arg: string) => arg.replaceAll('\\', '/').endsWith('jest.integration.config.js'))).toBe(true);
    expect(spec.args).toContain('--runInBand');
    expect(spec.command.endsWith('.cmd')).toBe(false);
    expect(spec.shell).toBe(false);
  });

  test('removes server-only secrets from the child environment', () => {
    const environment = buildChildEnvironment(
      {
        EXPO_PUBLIC_SUPABASE_KEY: 'publishable-test-key',
        SUPABASE_SERVICE_ROLE_KEY: 'service-role-test-key',
        SUPABASE_DB_PASSWORD: 'database-password-test',
      },
      { RLS_ADMIN_EMAIL: 'admin@test.invalid', RLS_ADMIN_PASSWORD: 'temporary-test-password' },
    );
    expect(environment.EXPO_PUBLIC_SUPABASE_KEY).toBe('publishable-test-key');
    expect(environment.RLS_ADMIN_PASSWORD).toBe('temporary-test-password');
    expect(environment.SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
    expect(environment.SUPABASE_DB_PASSWORD).toBeUndefined();
    expect(environment.RUN_SUPABASE_RLS_TESTS).toBe('1');
  });

  test('preserves a password when Windows sends pasted input and Enter in one chunk', () => {
    const result = consumeHiddenChunk('', 'CorrectHorseBattery9!\r');
    expect(result.value).toBe('CorrectHorseBattery9!');
    expect(result.completed).toBe(true);
    expect(result.cancelled).toBe(false);
  });

  test('handles backspace without exposing the password', () => {
    const result = consumeHiddenChunk('abc', '\u007fd\n');
    expect(result.value).toBe('abd');
    expect(result.completed).toBe(true);
  });
});
