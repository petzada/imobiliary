// Alerta de CRECI parado na fila há mais de 1 dia útil (E16-01, D24): o cron confere de hora em
// hora e avisa a plataforma por `notify.send` (a entrega é da E11-04), uma vez por envio.
import {
  auditLog,
  createDatabase,
  creciAtrasado,
  filaDoCreci,
  listJobOrganizations,
  prazoDoCreci,
  withJob,
  type Database,
} from '@imobiliary/db';
import { queueMessage, type QueueMessage } from '@imobiliary/shared/contracts';
import { and, eq } from 'drizzle-orm';
import { Pool } from 'pg';

import { producer } from '../events';

/** Marca em `audit_log` o envio já avisado (`alvo`: o instante da entrada na fila). */
const ACAO_ALERTA = 'creci.alerta_atraso';

type Aviso = Extract<QueueMessage, { tipo: 'notify.send' }>;

/** Id estável (no formato do contrato): repetir antes da marca não vira um segundo aviso. */
async function idDoAlerta(orgId: string, entrada: string) {
  const bytes = new TextEncoder().encode(`${orgId}:${entrada}`);
  const resumo = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return `creci-atraso-${Array.from(resumo, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 48)}`;
}

/** `db` é o login `imobiliary_jobs`. Devolve quantos avisos publicou. */
export async function alertarCreciAtrasado(
  db: Database,
  publicar: (aviso: Aviso) => Promise<unknown>,
  agora: Date,
): Promise<number> {
  let avisos = 0;
  for (const { orgId } of await listJobOrganizations(db)) {
    const item = await withJob(db, { orgId }, async (tx) => {
      const [naFila] = await filaDoCreci(tx);
      if (!naFila || !creciAtrasado(naFila.solicitadoEm, agora)) return null;
      const entrada = naFila.solicitadoEm.toISOString();
      const [avisado] = await tx
        .select({ id: auditLog.id })
        .from(auditLog)
        .where(
          and(
            eq(auditLog.orgId, orgId),
            eq(auditLog.acao, ACAO_ALERTA),
            eq(auditLog.alvo, entrada),
          ),
        );
      return avisado ? null : { entrada, prazo: prazoDoCreci(naFila.solicitadoEm) };
    });
    if (!item) continue;
    await publicar(
      queueMessage<'notify.send'>(
        'notify.send',
        { destinatario: { tipo: 'plataforma' }, aviso: { modelo: 'creci_atrasado', orgId } },
        { id: await idDoAlerta(orgId, item.entrada), ocorridoEm: item.prazo.toISOString() },
      ),
    );
    // Marca depois de publicar: fila fora do ar, a próxima hora tenta de novo.
    await withJob(db, { orgId }, (tx) =>
      tx.insert(auditLog).values({ orgId, acao: ACAO_ALERTA, alvo: item.entrada }),
    );
    avisos++;
  }
  return avisos;
}

export async function conferirFilaDoCreci(env: Env, agora: Date): Promise<void> {
  // Login do papel `imobiliary_jobs` (RLS), com o cache do Hyperdrive desligado (docs/db.md).
  const pool = new Pool({ connectionString: env.HYPERDRIVE.connectionString, max: 2 });
  pool.on('error', () => undefined);
  try {
    await alertarCreciAtrasado(
      createDatabase(pool),
      (aviso) => producer(env, 'notify.send').send(aviso),
      agora,
    );
  } finally {
    await pool.end();
  }
}
