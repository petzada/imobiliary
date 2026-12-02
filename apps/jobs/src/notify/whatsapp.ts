// Cuidados com o número da plataforma (RF-57): limite de taxa, pausa com a sessão caída e o
// alerta ao admin (RF-52, RF-95).
import { type Database, type Transaction, webhookEvent, withJob } from '@imobiliary/db';
import { queueMessage } from '@imobiliary/shared/contracts';
import {
  FalhaDeEnvio,
  FONTE_SESSAO,
  idDoAlertaDeWhatsapp,
  lerEventoDaSessao,
} from '@imobiliary/shared/notify';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Desfecho, MensagemDeAviso } from './executar';

export interface Limites {
  /** Do número da plataforma inteiro. */
  porMinuto: number;
  porPessoaPorHora: number;
}

/** Volume baixo de propósito: reduz o risco de bloqueio do número (§18). */
export const LIMITES: Limites = { porMinuto: 20, porPessoaPorHora: 30 };

/** Por quanto tempo uma queda recente dispensa a tentativa. Depois, tenta-se de novo. */
const PAUSA_APOS_QUEDA_MS = 2 * 60_000;

const TAXA = 'whatsapp.taxa';

/** Vaga livre de uma janela: uma linha por vaga, achada pelo índice único. */
async function vaga(tx: Transaction, janela: string, total: number) {
  const vagas = Array.from({ length: total }, (_, i) => `${janela}:${i}`);
  const usadas = await tx
    .select({ id: webhookEvent.eventoId })
    .from(webhookEvent)
    .where(and(eq(webhookEvent.fonte, TAXA), inArray(webhookEvent.eventoId, vagas)));
  const ocupadas = new Set(usadas.map((linha) => linha.id));
  return vagas.find((nome) => !ocupadas.has(nome));
}

async function sessaoCaida(tx: Transaction, agora: Date) {
  const [ultimo] = await tx
    .select({ id: webhookEvent.eventoId })
    .from(webhookEvent)
    .where(eq(webhookEvent.fonte, FONTE_SESSAO))
    .orderBy(desc(webhookEvent.eventoId))
    .limit(1);
  const evento = ultimo && lerEventoDaSessao(ultimo.id);
  return (
    evento?.estado === 'close' && agora.getTime() - evento.quando.getTime() < PAUSA_APOS_QUEDA_MS
  );
}

/** Chame antes de cada envio. Recusa como falha temporária: a fila tenta depois. */
export async function liberarWhatsapp(
  db: Database,
  userId: string,
  agora: Date,
  limites: Limites = LIMITES,
) {
  const recusa = await withJob(db, 'global', async (tx) => {
    if (await sessaoCaida(tx, agora)) return 'sessao_desconectada';
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${TAXA}, 0))`);
    const instante = agora.toISOString();
    const doNumero = await vaga(tx, `numero:${instante.slice(0, 16)}`, limites.porMinuto);
    const daPessoa = await vaga(
      tx,
      `pessoa:${userId}:${instante.slice(0, 13)}`,
      limites.porPessoaPorHora,
    );
    if (!doNumero || !daPessoa) return 'limite_de_taxa';
    await tx
      .insert(webhookEvent)
      .values(
        [doNumero, daPessoa].map((eventoId) => ({ fonte: TAXA, eventoId, processadoEm: agora })),
      );
    return null;
  });
  if (recusa) throw new FalhaDeEnvio(recusa, true);
}

/**
 * Aviso aos administradores quando o WhatsApp não entrega. O id vale por hora: muitas falhas
 * viram um e-mail só. Limite de taxa não é defeito.
 */
export function alertaDoWhatsapp(
  desfecho: Desfecho,
  mensagem: MensagemDeAviso,
  agora = new Date(),
) {
  const falhou = desfecho.falhas.some(
    (falha) => falha.canal === 'whatsapp' && falha.codigo !== 'limite_de_taxa',
  );
  if (!falhou) return undefined;
  return queueMessage(
    'notify.send',
    {
      destinatario: { tipo: 'plataforma' },
      aviso: { modelo: 'whatsapp_desconectado', desde: mensagem.ocorridoEm },
    },
    { id: idDoAlertaDeWhatsapp(agora), ocorridoEm: agora.toISOString() },
  );
}
