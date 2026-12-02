// Ambiente local dos Workers (ADR 0002): liga o Hyperdrive simulado ao banco de
// DATABASE_URL, lido do ambiente ou do .dev.vars da raiz. Nunca imprime o valor.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

export const HYPERDRIVE_VAR = 'CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE';

const rootDevVars = join(import.meta.dirname, '..', '.dev.vars');

/** Sem banco configurado, vale o endereço fictício do wrangler.jsonc. */
export function applyLocalEnv(env = process.env, file = rootDevVars) {
  if (env[HYPERDRIVE_VAR]) return;
  const url =
    env.DATABASE_URL ||
    (existsSync(file) ? parseEnv(readFileSync(file, 'utf8')).DATABASE_URL : undefined);
  if (url) env[HYPERDRIVE_VAR] = url;
}
