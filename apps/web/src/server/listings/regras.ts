// Regras de status da carteira (RF-45). Sem imports de servidor: a tela usa as mesmas para
// decidir quais ações oferecer; quem garante é a server function.
import type { ListingStatus, Purpose } from '@imobiliary/shared/contracts';

export type Destino = Exclude<ListingStatus, 'rascunho'>;

export interface Situacao {
  status: ListingStatus;
  finalidade: Purpose | null;
  excluido: boolean;
}

/** `null` quando a troca vale; senão, o motivo. Publicar rascunho é só pela revisão (E10-07). */
export function motivoDaRecusa(atual: Situacao, destino: Destino): string | null {
  if (atual.excluido) return 'Restaure o imóvel antes';
  if (atual.status === 'rascunho') return 'Publique o rascunho pela revisão';
  if (destino === 'vendido' && atual.finalidade !== 'venda') return 'Só imóvel à venda é vendido';
  if (destino === 'alugado' && atual.finalidade !== 'locacao') {
    return 'Só imóvel para locação é alugado';
  }
  return null;
}

/** A troca vale e muda alguma coisa. */
export const podeIrPara = (atual: Situacao, destino: Destino) =>
  atual.status !== destino && motivoDaRecusa(atual, destino) === null;
