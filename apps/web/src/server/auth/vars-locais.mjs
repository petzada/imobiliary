// Só para o `vite dev` (nunca entra no build): leva ao Worker local as variáveis e o banco de
// autenticação do `.dev.vars` da raiz. Sem segredo no arquivo, um é gerado a cada subida e as
// sessões caem.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

const RAIZ = join(import.meta.dirname, '../../../../../.dev.vars');
const BANCO = 'CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_AUTH';

const ler = (arquivo) => (existsSync(arquivo) ? parseEnv(readFileSync(arquivo, 'utf8')) : {});

/** Liga o `HYPERDRIVE_AUTH` simulado ao login do Better Auth. Nunca imprime o valor. */
export function aplicarBancoDeAuth(env = process.env, arquivo = RAIZ) {
  const url = env.DATABASE_AUTH_URL || ler(arquivo).DATABASE_AUTH_URL;
  if (url) env[BANCO] ??= url;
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
];

export function varsLocais(arquivo = RAIZ) {
  const lidas = ler(arquivo);
  const presentes = Object.fromEntries(
    NOMES.flatMap((nome) => (lidas[nome] ? [[nome, lidas[nome]]] : [])),
  );
  return {
    AUTH_MODO: 'local',
    BETTER_AUTH_SECRET: randomBytes(32).toString('base64url'),
    ...presentes,
  };
}
