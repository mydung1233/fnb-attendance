import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const requiredIds = ['PHASE2_BRANCH_A_ID', 'PHASE2_BRANCH_B_ID', 'PHASE2_MANAGER_A_UID', 'PHASE2_EMPLOYEE_A_UID', 'PHASE2_MANAGER_B_UID', 'PHASE2_EMPLOYEE_B_UID'];
const roleNames = ['ADMIN', 'MANAGER_A', 'EMPLOYEE_A', 'MANAGER_B', 'EMPLOYEE_B'];

function spawnJest(environment, extraArgs = []) {
  const jestPath = path.join(root, 'node_modules', 'jest', 'bin', 'jest.js');
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [jestPath, '--config', path.join(root, 'jest.phase2.integration.config.js'), ...extraArgs, '--runInBand'], { cwd: root, env: environment, stdio: 'inherit', shell: false });
    child.on('error', (error) => {
      console.error(`Jest child process error (${error.code ?? 'unknown'}): ${error.message}`);
      resolve(1);
    });
    child.on('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
}

export function smokePhase2Jest() {
  const environment = { ...process.env };
  delete environment.RUN_SUPABASE_PHASE2_TESTS;
  delete environment.SUPABASE_SERVICE_ROLE_KEY;
  delete environment.SUPABASE_DB_PASSWORD;
  return spawnJest(environment, ['--runTestsByPath', 'tests/supabase.phase2.integration.test.ts']);
}

export function runPhase2LiveTests({ credentials, ids }) {
  for (const name of requiredIds) if (!ids?.[name]) throw new Error(`Missing exact fixture ID: ${name}`);
  for (const role of roleNames) if (!credentials?.[`PHASE2_${role}_EMAIL`] || !credentials?.[`PHASE2_${role}_PASSWORD`]) throw new Error(`Missing in-memory credential: PHASE2_${role}`);
  const childEnv = { ...process.env, ...ids, ...credentials, RUN_SUPABASE_PHASE2_TESTS: '1' };
  delete childEnv.SUPABASE_SERVICE_ROLE_KEY;
  delete childEnv.SUPABASE_DB_PASSWORD;
  return spawnJest(childEnv);
}

function askHidden(label) {
  output.write(`${label}: `);
  if (!input.isTTY || !input.setRawMode) throw new Error('An interactive PowerShell terminal is required for hidden credential input.');
  return new Promise((resolve, reject) => {
    let value = '';
    let finished = false;
    const onData = (chunk) => {
      for (const char of String(chunk)) {
        if (char === '\u0003') { cleanup(); reject(new Error('Cancelled.')); return; }
        if (char === '\r' || char === '\n') { cleanup(); output.write('\n'); resolve(value); return; }
        if (char === '\b' || char === '\u007f') value = value.slice(0, -1);
        else if (char !== '\u001b') value += char;
      }
    };
    const cleanup = () => {
      if (finished) return;
      finished = true;
      input.off('data', onData);
      if (input.isTTY && input.setRawMode) input.setRawMode(false);
      input.pause();
    };
    input.setRawMode(true); input.resume(); input.on('data', onData);
  });
}

async function main() {
  const ids = Object.fromEntries(requiredIds.map((name) => [name, process.env[name]]));
  const rl = readline.createInterface({ input, output });
  const credentials = {};
  try {
    for (const role of roleNames) {
      credentials[`PHASE2_${role}_EMAIL`] = await rl.question(`${role} email: `);
      credentials[`PHASE2_${role}_PASSWORD`] = await askHidden(`${role} password`);
    }
    const code = await runPhase2LiveTests({ credentials, ids });
    process.exitCode = code;
  } finally {
    rl.close();
    for (const role of roleNames) credentials[`PHASE2_${role}_PASSWORD`] = '';
    if (input.isTTY && input.setRawMode) input.setRawMode(false);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((error) => { console.error(error.message); process.exitCode = 1; });
