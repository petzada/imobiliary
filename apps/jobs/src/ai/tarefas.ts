// O que muda entre os trabalhos de IA: o pedido que se monta e como se lê a resposta.
import { listing, type Transaction } from '@imobiliary/db';
import {
  type AiModel,
  type CampoDoImovelParaIa,
  CAMPOS_DO_IMOVEL_PARA_IA,
  lerSaidaDeTexto,
  type PedidoDeIa,
  pedidoDeTexto,
  type RegistroDoTrabalho,
} from '@imobiliary/shared/ai';
import type { ErrorCode } from '@imobiliary/shared/contracts';
import { and, eq, isNull } from 'drizzle-orm';

export interface Tarefa {
  tipo: 'texto' | 'fotos';
  /** Roda na transação da organização. `erro` encerra o trabalho sem chamar a IA. */
  montar(
    tx: Transaction,
    trabalho: { listingId: string; registro: RegistroDoTrabalho },
    modelo: AiModel,
  ): Promise<PedidoDeIa | { erro: ErrorCode }>;
  /** Resposta do modelo → resultado do contrato; `null` quando não dá para usar. */
  ler(resposta: string): object | null;
}

/** Só as colunas permitidas saem do banco: endereço e coordenada nem são lidos. */
const colunas = Object.fromEntries(
  CAMPOS_DO_IMOVEL_PARA_IA.map((campo) => [campo, listing[campo]]),
) as Pick<typeof listing, CampoDoImovelParaIa>;

export const tarefaDeTexto: Tarefa = {
  tipo: 'texto',
  async montar(tx, { listingId, registro }, modelo) {
    const [imovel] = await tx
      .select(colunas)
      .from(listing)
      .where(and(eq(listing.id, listingId), isNull(listing.excluidoEm)));
    if (!imovel) return { erro: 'nao_encontrado' };
    return pedidoDeTexto(imovel, registro.tom ?? 'direto', modelo);
  },
  ler: lerSaidaDeTexto,
};

/** A análise das fotos (variante de 800 px, prompt e leitura) é da E14-03. */
export const tarefaDeFotos: Tarefa = {
  tipo: 'fotos',
  montar: () => Promise.resolve({ erro: 'nao_implementado' }),
  ler: () => null,
};
