// `pnpm preview`: `wrangler dev` sobre o build, com os logins dos papéis e a autenticação em modo
// local (e-mail e Turnstile falsos). As chaves do `.dev.vars` não vão: o wrangler as mostraria.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';

import { aplicarLogins } from './vars-locais.mjs';

aplicarLogins();
const argumentos = [
  join(import.meta.dirname, '../../../../../scripts/with-local-env.mjs'),
  'wrangler',
  'dev',
  '--var',
  'AUTH_MODO:local',
  '--var',
  // Descartável: vale só enquanto este servidor local está de pé.
  `BETTER_AUTH_SECRET:${randomBytes(32).toString('base64url')}`,
  ...process.argv.slice(2),
];
spawn(process.execPath, argumentos, { stdio: 'inherit' }).on('exit', (codigo) => {
  process.exitCode = codigo ?? 1;
});
