import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import logic from './phase1-rls-runner-logic.cjs';
import { runPreflight } from './phase1-rls-preflight.mjs';

const { buildChildEnvironment, consumeHiddenChunk, getJestSpawnSpec } = logic;

function askHidden(question) {
  if (!input.isTTY || !output.isTTY || typeof input.setRawMode !== 'function') {
    throw new Error('A real interactive PowerShell terminal is required for hidden password input.');
  }
  return new Promise((resolve, reject) => {
    output.write(question);
    input.setRawMode(true);
    input.resume();
    let value = '';
    const cleanup = () => {
      input.setRawMode(false);
      input.pause();
      input.removeListener('data', onData);
      output.write('\n');
    };
    const onData = (chunk) => {
      const result = consumeHiddenChunk(value, chunk.toString('utf8'));
      value = result.value;
      if (result.cancelled) {
        cleanup();
        reject(new Error('Password entry cancelled.'));
      } else if (result.completed) {
        cleanup();
        resolve(value);
      }
    };
    input.on('data', onData);
  });
}

function runJest(environment, smokeTest = false) {
  const spec = getJestSpawnSpec();
  if (smokeTest) spec.args = [spec.args[0], 'tests/rbac.test.ts', '--runInBand'];
  return new Promise((resolve, reject) => {
    const child = spawn(spec.command, spec.args, {
      cwd: process.cwd(),
      env: environment,
      shell: spec.shell,
      stdio: 'inherit',
    });
    child.once('error', (error) => reject(error));
    child.once('exit', (code, signal) => {
      if (signal) reject(new Error(`Jest terminated by signal ${signal}.`));
      else resolve(code ?? 1);
    });
  });
}

async function main() {
  const smokeTest = process.argv.includes('--smoke-test');
  if (!process.env.EXPO_PUBLIC_SUPABASE_URL || !process.env.EXPO_PUBLIC_SUPABASE_KEY) {
    if (!smokeTest) {
      throw new Error('Run with the publishable Supabase variables available, for example: node --env-file=.env.local scripts/run-phase1-rls-test.mjs');
    }
  }

  let credentials = {};
  if (!smokeTest) {
    const names = [
      'RLS_ADMIN_EMAIL', 'RLS_ADMIN_PASSWORD',
      'RLS_MANAGER_EMAIL', 'RLS_MANAGER_PASSWORD',
      'RLS_EMPLOYEE_EMAIL', 'RLS_EMPLOYEE_PASSWORD',
    ];
    const supplied = names.filter((name) => process.env[name]);
    if (supplied.length > 0 && supplied.length < names.length) {
      throw new Error('Provide all six RLS_* variables together, or clear them and use interactive prompts.');
    }
    if (supplied.length === names.length) {
      credentials = Object.fromEntries(names.map((name) => [name, process.env[name]]));
      console.log('Using RLS credentials from the current PowerShell environment; passwords remain hidden.');
    } else {
      const rl = createInterface({ input, output });
      const adminEmail = (await rl.question('ADMIN test email: ')).trim();
      const managerEmail = (await rl.question('MANAGER test email: ')).trim();
      const employeeEmail = (await rl.question('EMPLOYEE test email: ')).trim();
      rl.close();
      const adminPassword = await askHidden('ADMIN test password (hidden): ');
      const managerPassword = await askHidden('MANAGER test password (hidden): ');
      const employeePassword = await askHidden('EMPLOYEE test password (hidden): ');
      credentials = {
        RLS_ADMIN_EMAIL: adminEmail,
        RLS_ADMIN_PASSWORD: adminPassword,
        RLS_MANAGER_EMAIL: managerEmail,
        RLS_MANAGER_PASSWORD: managerPassword,
        RLS_EMPLOYEE_EMAIL: employeeEmail,
        RLS_EMPLOYEE_PASSWORD: employeePassword,
      };
    }
  }

  const childEnvironment = buildChildEnvironment(process.env, credentials);
  if (!smokeTest) await runPreflight(childEnvironment);
  return runJest(childEnvironment, smokeTest);
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(`Phase 1 RLS runner failed: ${error.message}`);
  process.exitCode = 1;
}
