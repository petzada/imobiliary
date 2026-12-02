// Ponto de integração com a cobrança (E15-05): toda mudança de equipe passa por aqui, depois de
// confirmada no banco. Sem APIs do Worker.
import { membership, type Transaction } from '@imobiliary/db';
import { log } from '@imobiliary/observability';

import type { ContextoMembro } from '../org/acesso';
import { contarAssentos, type Assentos } from './assentos';

export interface CobrancaDeAssentos {
  /** Recebe o total atual (não a diferença): repetir a chamada não cobra a mais. */
  assentosMudaram(evento: { orgId: string; assentos: Assentos }): Promise<void>;
}

/** Até a E15-05 ligar a assinatura, nada é cobrado. */
export const cobrancaDeAssentos: CobrancaDeAssentos = {
  assentosMudaram: () => Promise.resolve(),
};

/** Os assentos da organização do contexto (RLS). */
export async function assentosDaOrganizacao(tx: Transaction): Promise<Assentos> {
  return contarAssentos(
    await tx.select({ papel: membership.papel, ativo: membership.ativo }).from(membership),
  );
}

/**
 * A equipe já mudou: falha da cobrança não desfaz nem esconde a mudança. A E15-05 reconcilia
 * pelo total (`assentosDaOrganizacao`).
 */
export async function avisarCobranca(
  cobranca: CobrancaDeAssentos,
  orgId: string,
  noBanco: ContextoMembro['noBanco'],
): Promise<void> {
  try {
    await cobranca.assentosMudaram({ orgId, assentos: await noBanco(assentosDaOrganizacao) });
  } catch (erro) {
    log.error({
      outcome: 'assentos-nao-informados',
      org_id: orgId,
      error: erro instanceof Error ? erro.name : typeof erro,
    });
  }
}
