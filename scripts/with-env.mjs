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

const [command, ...args] = process.argv.slice(2);
if (!command) throw new Error('A command is required.');
const child = spawn(command, args, { stdio: 'inherit', env: process.env, shell: process.platform === 'win32' });
child.on('error', (error) => {
  console.error(`Unable to start ${command}: ${error.message}`);
  process.exitCode = 1;
});
child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
