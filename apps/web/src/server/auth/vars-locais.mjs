// Só para o `vite dev` (nunca entra no build): leva ao Worker local as variáveis de autenticação
// do `.dev.vars` da raiz. Sem segredo no arquivo, um é gerado a cada subida e as sessões caem.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

const NOMES = [
  'BETTER_AUTH_SECRET',
  'BETTER_AUTH_URL',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'RESEND_API_KEY',
  'EMAIL_REMETENTE',
  'TURNSTILE_SITE_KEY',
  'TURNSTILE_SECRET_KEY',
];

export function varsLocais(arquivo = join(import.meta.dirname, '../../../../../.dev.vars')) {
  const lidas = existsSync(arquivo) ? parseEnv(readFileSync(arquivo, 'utf8')) : {};
  const presentes = Object.fromEntries(
    NOMES.flatMap((nome) => (lidas[nome] ? [[nome, lidas[nome]]] : [])),
  );
  return {
    AUTH_MODO: 'local',
    BETTER_AUTH_SECRET: randomBytes(32).toString('base64url'),
    ...presentes,
  };
}
