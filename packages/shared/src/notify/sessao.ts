// Sessão do WhatsMiau (`connection.update`) e confirmações de entrega, guardadas em
// `webhook_event` sem dado pessoal. Quem grava é o webhook; leem a fila de avisos e o admin
// (RF-95, E16-05).
import type { z } from 'zod';

import type { WhatsappStatus } from '../contracts';

export const FONTE_SESSAO = 'whatsmiau.conexao';
export const FONTE_ENTREGA = 'whatsmiau.entrega';

export type EstadoDaSessao = 'open' | 'connecting' | 'close';

/**
 * Id do aviso `whatsapp_desconectado`, o mesmo para a queda da sessão e para a falha de envio:
 * na mesma hora, o admin recebe um e-mail só.
 */
export const idDoAlertaDeWhatsapp = (quando: Date) =>
  `whatsapp-fora-${quando.toISOString().slice(0, 13).replace(/\D/g, '')}`;
/** Resposta de `admin.whatsappStatus`. */
export type SituacaoDaSessao = z.output<typeof WhatsappStatus>;

const ESTADOS: Record<EstadoDaSessao, SituacaoDaSessao['estado']> = {
  open: 'conectado',
  connecting: 'conectando',
  close: 'desconectado',
};

/** Começa pelo instante, então a ordem do texto é a ordem no tempo. */
export const eventoDaSessao = (quando: Date, estado: EstadoDaSessao, instancia: string) =>
  `${quando.toISOString()}|${estado}|${instancia}`;

export function lerEventoDaSessao(eventoId: string) {
  const [instante = '', estado = ''] = eventoId.split('|');
  const quando = new Date(instante);
  if (Number.isNaN(quando.getTime()) || !Object.hasOwn(ESTADOS, estado)) return null;
  return { quando, estado: estado as EstadoDaSessao };
}

/**
 * Situação atual a partir dos eventos, do mais novo ao mais antigo: o estado do último e desde
 * quando ele vale sem interrupção. `null` sem nenhum evento.
 */
export function situacaoDaSessao(eventosDoMaisNovo: readonly string[]): SituacaoDaSessao | null {
  const lidos = eventosDoMaisNovo.flatMap((id) => lerEventoDaSessao(id) ?? []);
  const [atual] = lidos;
  if (!atual) return null;
  const fim = lidos.findIndex((evento) => evento.estado !== atual.estado);
  const primeiro = lidos[(fim === -1 ? lidos.length : fim) - 1]!;
  return { estado: ESTADOS[atual.estado], desde: primeiro.quando.toISOString() };
}
