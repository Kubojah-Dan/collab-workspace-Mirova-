import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

try {
  process.loadEnvFile(resolve(process.cwd(), '.env'));
} catch (error) {
  if (error?.code === 'ENOENT') {
    console.error('Missing .env. Copy .env.example to .env and set SESSION_SECRET and SYNC_SECRET.');
    process.exit(1);
  }
  throw error;
}

function run(command, args) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(command, args, { stdio: 'inherit', env: process.env, shell: process.platform === 'win32' });
    child.on('error', rejectRun);
    child.on('exit', (code, signal) => {
      if (code === 0) resolveRun();
      else rejectRun(new Error(`${command} exited with ${code ?? signal}`));
    });
  });
}

try {
  await run('pnpm', ['--filter', '@mirova/shared', 'build']);
  await run('pnpm', ['--filter', '@mirova/database', 'build']);
  await run('pnpm', ['--parallel', '--filter', '@mirova/web', '--filter', '@mirova/sync', 'dev']);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
