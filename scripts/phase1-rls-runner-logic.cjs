const path = require('node:path');

function consumeHiddenChunk(value, chunk) {
  let nextValue = value;
  for (const key of String(chunk)) {
    if (key === '\u0003') return { value: nextValue, completed: false, cancelled: true };
    if (key === '\r' || key === '\n') return { value: nextValue, completed: true, cancelled: false };
    if (key === '\u0008' || key === '\u007f') nextValue = nextValue.slice(0, -1);
    else if (key !== '\u001b') nextValue += key;
  }
  return { value: nextValue, completed: false, cancelled: false };
}

function getJestSpawnSpec({ execPath = process.execPath, projectRoot = path.resolve(__dirname, '..') } = {}) {
  return {
    command: execPath,
    args: [
      path.join(projectRoot, 'node_modules', 'jest', 'bin', 'jest.js'),
      '--config',
      path.join(projectRoot, 'jest.integration.config.js'),
      'tests/supabase.rls.integration.test.ts',
      '--runInBand',
    ],
    shell: false,
  };
}

function buildChildEnvironment(parentEnvironment, credentials = {}) {
  const blocked = new Set(['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_DB_PASSWORD']);
  const safeEnvironment = Object.fromEntries(
    Object.entries(parentEnvironment).filter(([key]) => !blocked.has(key)),
  );
  return { ...safeEnvironment, ...credentials, RUN_SUPABASE_RLS_TESTS: '1' };
}

module.exports = { buildChildEnvironment, consumeHiddenChunk, getJestSpawnSpec };
