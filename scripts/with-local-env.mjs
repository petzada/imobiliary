// Uso, a partir de um app: node ../../scripts/with-local-env.mjs wrangler dev [opções]
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { applyLocalEnv } from './local-env.mjs';

const [command, ...args] = process.argv.slice(2);
if (command !== 'wrangler') throw new Error('Só o wrangler é suportado.');

applyLocalEnv();
const bin = join(process.cwd(), 'node_modules', 'wrangler', 'bin', 'wrangler.js');
spawn(process.execPath, [bin, ...args], { stdio: 'inherit' }).on('exit', (code) => {
  process.exitCode = code ?? 1;
});
