// `pnpm preview`: `wrangler dev` sobre o build, com os logins dos papéis e a autenticação em modo
// local (e-mail e Turnstile falsos). As chaves do `.dev.vars` não vão: o wrangler as mostraria.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';

import { gerarVapid } from '../../../scripts/gera-vapid.mjs';
import { aplicarLogins } from './vars-locais.mjs';

aplicarLogins();
// Também descartáveis: ao ativar os avisos de novo, o navegador refaz a inscrição.
const vapid = Object.entries(await gerarVapid()).flatMap(([nome, valor]) => [
  '--var',
  `${nome}:${valor}`,
]);
const argumentos = [
  join(import.meta.dirname, '../../../../../scripts/with-local-env.mjs'),
  'wrangler',
  'dev',
  '--var',
  'AUTH_MODO:local',
  '--var',
  // Descartável: vale só enquanto este servidor local está de pé.
  `BETTER_AUTH_SECRET:${randomBytes(32).toString('base64url')}`,
  '--var',
  `IP_HASH_SALT:${randomBytes(32).toString('base64url')}`,
  ...vapid,
  ...process.argv.slice(2),
];
spawn(process.execPath, argumentos, { stdio: 'inherit' }).on('exit', (codigo) => {
  process.exitCode = codigo ?? 1;
});
