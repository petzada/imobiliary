// Prazos do ciclo de vida do anúncio (RF-45, RF-46, D21). Um lugar só: o painel (apps/web) e o
// job diário (apps/jobs) precisam concordar.
import type { ListingStatus } from '../contracts/listing';

export const PRAZOS_DIAS = {
  /** Vendido/alugado fica com selo, sem preço nem contato, e depois sai da vitrine (D21). */
  selo: 30,
  /** Sem atualização: pede para confirmar se ainda está disponível. */
  alerta: 60,
  /** Sem confirmação: o anúncio é pausado. */
  pausa: 90,
  /** Excluído pode ser restaurado; só depois a exclusão é definitiva. */
  lixeira: 30,
  /** Validade do link de um clique. */
  link: 30,
} as const;

const DIA = 86_400_000;

/** O instante `dias` antes de `agora`. */
export const diasAntes = (agora: Date, dias: number) => new Date(agora.getTime() - dias * DIA);

/** Anúncios que se dizem disponíveis, com preço e contato: são os que precisam de confirmação. */
export const STATUS_CONFIRMAVEIS = ['publicado', 'reservado'] as const satisfies ListingStatus[];

export const ehConfirmavel = (status: ListingStatus): boolean =>
  (STATUS_CONFIRMAVEIS as readonly ListingStatus[]).includes(status);

type Momento = Date | string | null | undefined;
const ms = (momento: Momento) => (momento ? new Date(momento).getTime() : 0);

/**
 * De quando é a última notícia do anúncio: publicação, confirmação ou alteração. É daqui que os
 * 60 e os 90 dias contam. Por isso, escrita automática em `listing` preserva `atualizado_em`.
 */
export function ultimaNoticia(anuncio: {
  publicadoEm?: Momento;
  confirmadoEm?: Momento;
  atualizadoEm: Momento;
}): Date {
  const { publicadoEm, confirmadoEm, atualizadoEm } = anuncio;
  return new Date(Math.max(ms(publicadoEm), ms(confirmadoEm), ms(atualizadoEm)));
}

export const precisaConfirmar = (
  anuncio: Parameters<typeof ultimaNoticia>[0] & { status: ListingStatus },
  agora = new Date(),
) =>
  ehConfirmavel(anuncio.status) && ultimaNoticia(anuncio) <= diasAntes(agora, PRAZOS_DIAS.alerta);

/** Dias que faltam para sair da lixeira; zero quando o prazo acabou. */
export const diasNaLixeira = (excluidoEm: Date | string, agora = new Date()) =>
  Math.max(0, Math.ceil((ms(excluidoEm) + PRAZOS_DIAS.lixeira * DIA - agora.getTime()) / DIA));

/** O mesmo recorte de status e datas da view `vitrine.listing_public`. */
export function estaNaVitrine(
  anuncio: { status: ListingStatus; vendidoEm?: Momento; excluidoEm?: Momento },
  agora = new Date(),
): boolean {
  if (anuncio.excluidoEm) return false;
  if (ehConfirmavel(anuncio.status)) return true;
  if (anuncio.status !== 'vendido' && anuncio.status !== 'alugado') return false;
  return ms(anuncio.vendidoEm) > diasAntes(agora, PRAZOS_DIAS.selo).getTime();
}
