// `listing.changed` (PRD §10.5.5): limpa o cache da vitrine e atualiza o feed dos portais.
// Chame depois da transação confirmada, nunca dentro do `noBanco`.
import '@tanstack/react-start/server-only';
import { log } from '@imobiliary/observability';
import type { QueuePayload } from '@imobiliary/shared/contracts';
import { env } from 'cloudflare:workers';

type Mudanca = QueuePayload<'listing.changed'>;
interface Fila {
  sendBatch(mensagens: { body: Mudanca }[]): Promise<unknown>;
}

const LOTE = 100;

/** A mudança já está gravada: falha na fila vai para o log e não desfaz a ação. */
export async function avisarMudanca(orgId: string, listingIds: string[]): Promise<void> {
  const fila = (env as { QUEUE_LISTING_CHANGED?: Fila }).QUEUE_LISTING_CHANGED;
  try {
    if (!fila) throw new Error('fila ausente');
    for (let i = 0; i < listingIds.length; i += LOTE) {
      const lote = listingIds.slice(i, i + LOTE);
      await fila.sendBatch(lote.map((listingId) => ({ body: { orgId, listingId } })));
    }
  } catch (erro) {
    log.error({
      outcome: 'listing-changed-falhou',
      total: listingIds.length,
      error: erro instanceof Error ? erro.name : typeof erro,
    });
  }
}
