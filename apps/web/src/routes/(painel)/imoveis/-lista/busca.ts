// Filtros da lista na URL. Baixa com a tela; a rota só usa o tipo.
import type { FnInput, ListingStatus, Purpose } from '@imobiliary/shared/contracts';

export const STATUS = [
  'rascunho',
  'publicado',
  'pausado',
  'reservado',
  'vendido',
  'alugado',
] as const satisfies readonly ListingStatus[];

/** Máximo do contrato: a lista é virtualizada, então uma página cobre quase toda carteira. */
export const POR_PAGINA = 500;

export type Busca = {
  status?: ListingStatus[];
  finalidade?: Purpose;
  cidade?: string;
  /** Fila "precisa de localização". */
  fila?: true;
  lixeira?: true;
  pagina?: number;
};

const ehStatus = (valor: unknown): valor is ListingStatus =>
  (STATUS as readonly unknown[]).includes(valor);

/** Parâmetro desconhecido ou inválido some, em vez de quebrar a tela. */
export function lerBusca(busca: Record<string, unknown>): Busca {
  const status = Array.isArray(busca.status) ? [...new Set(busca.status.filter(ehStatus))] : [];
  const cidade = typeof busca.cidade === 'string' ? busca.cidade.trim().slice(0, 80) : '';
  const pagina = Number(busca.pagina);
  return {
    ...(status.length > 0 && { status }),
    ...((busca.finalidade === 'venda' || busca.finalidade === 'locacao') && {
      finalidade: busca.finalidade,
    }),
    ...(cidade && { cidade }),
    ...(busca.fila === true && { fila: true }),
    ...(busca.lixeira === true && { lixeira: true }),
    ...(Number.isInteger(pagina) && pagina > 1 && { pagina }),
  };
}

export const paraEntrada = (busca: Busca): FnInput<'listings.list'> => ({
  ...(busca.status && { status: busca.status }),
  ...(busca.finalidade && { finalidade: busca.finalidade }),
  ...(busca.cidade && { cidade: busca.cidade }),
  ...(busca.fila && { precisaLocalizacao: true }),
  lixeira: busca.lixeira ?? false,
  pagina: busca.pagina ?? 1,
  porPagina: POR_PAGINA,
});

export const temFiltro = ({ status, finalidade, cidade, fila }: Busca) =>
  Boolean(status ?? finalidade ?? cidade ?? fila);
