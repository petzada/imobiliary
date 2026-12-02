// Trava do seed: dados de exemplo nunca entram num banco que pareça de produção. Não há como
// ignorá-la por opção: na dúvida, use uma branch Neon limpa.
import type { Client } from 'pg';

const ENV_KEYS = ['NODE_ENV', 'APP_ENV', 'AMBIENTE', 'ENVIRONMENT', 'CLOUDFLARE_ENV'];
const PRODUCTION = /^(prod|production|producao|produção)$/i;
const PRODUCTION_NAME = /(^|[^a-z])prod(uction|ucao)?([^a-z]|$)/i;

/** Domínios que não entregam e-mail a ninguém (RFC 2606) e o dos stubs de demonstração. */
const FICTITIOUS_EMAIL =
  '(@|\\.)(test|example|invalid|localhost)$|@(example\\.(com|net|org)|exemplo\\.com(\\.br)?)$';

/** Sinais no ambiente e na string de conexão. As mensagens não repetem a string (tem senha). */
export function productionSignals(
  connectionString: string,
  env: Record<string, string | undefined> = process.env,
): string[] {
  const url = new URL(connectionString);
  const reasons = ENV_KEYS.filter((key) => PRODUCTION.test(env[key]?.trim() ?? '')).map(
    (key) => `a variável ${key} indica produção`,
  );
  if (PRODUCTION_NAME.test(url.pathname.slice(1))) reasons.push('o nome do banco indica produção');
  if (PRODUCTION_NAME.test(url.hostname)) reasons.push('o nome do servidor indica produção');
  return reasons;
}

/** Sinais nos dados: gente de verdade cadastrada. Banco ainda sem tabelas não tem nenhum. */
export async function productionDataSignals(client: Client): Promise<string[]> {
  const { rows } = await client.query<{ existe: boolean }>(
    `SELECT to_regclass('public."user"') IS NOT NULL AS existe`,
  );
  if (!rows[0]?.existe) return [];
  const found = await client.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM public."user" WHERE lower(email) !~ $1`,
    [FICTITIOUS_EMAIL],
  );
  const total = found.rows[0]?.total ?? 0;
  return total > 0 ? [`há ${total} conta(s) com e-mail que não é de teste`] : [];
}

export function refuseProduction(reasons: string[]) {
  if (reasons.length === 0) return;
  throw new Error(
    `Seed recusado, o banco parece de produção: ${reasons.join('; ')}. ` +
      'Aponte a DATABASE_URL para um banco de desenvolvimento (uma branch Neon limpa).',
  );
}
