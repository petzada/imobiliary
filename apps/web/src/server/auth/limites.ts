// Limites por conta, na mesma tabela `rate_limit` do Better Auth (que limita por IP e apaga as
// linhas vencidas). A chave leva só o HMAC do e-mail.
import { rateLimit, type Database } from '@imobiliary/db';
import { eq, sql } from 'drizzle-orm';

export async function chaveDeLimite(prefixo: string, email: string, segredo: string) {
  const bytes = new TextEncoder();
  const chave = await crypto.subtle.importKey(
    'raw',
    bytes.encode(segredo),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const hmac = await crypto.subtle.sign('HMAC', chave, bytes.encode(email.trim().toLowerCase()));
  const hex = [...new Uint8Array(hmac)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefixo}:${hex}`;
}

/**
 * Conta uma tentativa de forma atômica e diz se ela cabe no limite. A janela corre a partir da
 * última tentativa aceita: tentar durante o bloqueio não o prolonga.
 */
export async function consumirTentativa(
  db: Database,
  key: string,
  maximo: number,
  janelaSegundos: number,
  agora = Date.now(),
): Promise<boolean> {
  const corte = agora - janelaSegundos * 1000;
  const [linha] = await db
    .insert(rateLimit)
    .values({ key, count: 1, lastRequest: agora })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`CASE WHEN ${rateLimit.lastRequest} < ${corte} THEN 1
          ELSE LEAST(${rateLimit.count} + 1, ${maximo + 1}) END`,
        lastRequest: sql`CASE WHEN ${rateLimit.lastRequest} >= ${corte}
          AND ${rateLimit.count} >= ${maximo} THEN ${rateLimit.lastRequest} ELSE ${agora} END`,
      },
    })
    .returning({ count: rateLimit.count });
  return linha !== undefined && linha.count <= maximo;
}

export async function limparTentativas(db: Database, key: string) {
  await db.delete(rateLimit).where(eq(rateLimit.key, key));
}
