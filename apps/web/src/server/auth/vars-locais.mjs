// Só para os servidores locais (nunca entra no build): leva ao Worker os logins de banco e as
// variáveis de autenticação do `.dev.vars` da raiz. Sem segredo no arquivo, um é gerado a cada
// subida: as sessões caem e o `ip_hash` dos aceites deixa de ser comparável.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

import { HYPERDRIVE_VAR } from '../../../../../scripts/local-env.mjs';

const RAIZ = join(import.meta.dirname, '../../../../../.dev.vars');
/** Variável do Hyperdrive simulado e o login do papel que vai nela (docs/db.md). */
const LOGINS = {
  [HYPERDRIVE_VAR]: 'DATABASE_APP_URL',
  [`${HYPERDRIVE_VAR}_AUTH`]: 'DATABASE_AUTH_URL',
};

const ler = (arquivo) => (existsSync(arquivo) ? parseEnv(readFileSync(arquivo, 'utf8')) : {});

/**
 * Liga os Hyperdrives simulados aos logins da aplicação e do Better Auth. Nunca imprime.
 * @param {Record<string, string | undefined>} [env]
 */
export function aplicarLogins(env = process.env, arquivo = RAIZ) {
  const lidas = ler(arquivo);
  for (const [destino, nome] of Object.entries(LOGINS)) {
    const url = env[nome] || lidas[nome];
    if (url) env[destino] ??= url;
  }
}

const NOMES = [
  'BETTER_AUTH_SECRET',
  'BETTER_AUTH_URL',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'RESEND_API_KEY',
  'EMAIL_REMETENTE',
  'TURNSTILE_SITE_KEY',
  'TURNSTILE_SECRET_KEY',
  // Sal do `ip_hash` dos aceites (E18-01).
  'IP_HASH_SALT',
  // Web Push (`pnpm --filter @imobiliary/web vapid`).
  'VAPID_PUBLIC_KEY',
  'VAPID_PRIVATE_KEY',
  'VAPID_SUBJECT',
  // Webhook do WhatsMiau (E11-04).
  'WHATSMIAU_WEBHOOK_SECRET',
  'WHATSMIAU_INSTANCE',
];

export function varsLocais(arquivo = RAIZ) {
  const lidas = ler(arquivo);
  const presentes = Object.fromEntries(
    NOMES.flatMap((nome) => (lidas[nome] ? [[nome, lidas[nome]]] : [])),
  );
  return {
    AUTH_MODO: 'local',
    BETTER_AUTH_SECRET: randomBytes(32).toString('base64url'),
    IP_HASH_SALT: randomBytes(32).toString('base64url'),
    ...presentes,
  };
}
