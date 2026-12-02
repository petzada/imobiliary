// `wrangler dev` do Worker de tiles sobre o R2 local compartilhado. Nunca usa recurso remoto.
// Uso: pnpm --filter @imobiliary/tiles dev [--persist-to <dir>] [opções do wrangler dev]
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { appDir, takePersistFlag } from './local.mjs';

const { persist, rest } = takePersistFlag(process.argv.slice(2));
const wranglerPackage = createRequire(import.meta.url).resolve('wrangler/package.json');
const wrangler = join(wranglerPackage, '..', 'bin', 'wrangler.js');
const port = rest.includes('--port') ? [] : ['--port', process.env.TILES_PORT ?? '8788'];

console.log(`R2 local: ${persist}`);
const child = spawn(
  process.execPath,
  [wrangler, 'dev', '--local', '--ip', '127.0.0.1', '--persist-to', persist, ...port, ...rest],
  { cwd: appDir, stdio: 'inherit' },
);
child.on('exit', (code) => process.exit(code ?? 1));
