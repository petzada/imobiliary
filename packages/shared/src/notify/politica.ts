// Por quais canais cada aviso sai (RF-52, RF-57, D22). Os canais saem ao mesmo tempo, então uma
// falha no WhatsApp não atrasa o e-mail nem a notificação.
import type { NoticeModel, NotificationPreferences } from '../contracts';
import type { Canal } from './canal';

/** `membro`: pessoa da organização, com conta. Os outros só têm e-mail. */
export type Publico = 'membro' | 'plataforma' | 'externo';

/**
 * Só transacionais para quem tem conta e deu opt-in: nada de cobrança, reajuste ou qualquer
 * mensagem de venda pelo número da plataforma.
 */
export const MODELOS_NO_WHATSAPP: readonly NoticeModel[] = [
  'lead_novo',
  'visita_pedida',
  'visita_confirmacao',
  'denuncia_recebida',
  'creci_aprovado',
  'creci_recusado',
  'confirmar_disponibilidade',
  'anuncio_pausado',
];

/** Avisos de conta, cobrança e lei: o e-mail sai mesmo com o e-mail de avisos desligado. */
export const MODELOS_SEMPRE_POR_EMAIL: readonly NoticeModel[] = [
  'boas_vindas',
  'creci_aprovado',
  'creci_recusado',
  'convite_equipe',
  'teste_terminando',
  'cobranca_atrasada',
  'vitrine_pausada',
  'reajuste_anual',
  'moderacao',
  'codigo_verificacao',
  'pedido_titular',
];

const SO_EMAIL: readonly NoticeModel[] = ['resumo_diario', 'codigo_verificacao', 'convite_equipe'];

export interface Alvo {
  publico: Publico;
  preferencias: NotificationPreferences;
  telefone: boolean;
  email: boolean;
  aparelhos: boolean;
}

const so = (condicoes: readonly [Canal, boolean][]) =>
  condicoes.flatMap(([canal, sim]) => (sim ? [canal] : []));

export function planejarCanais(modelo: NoticeModel, alvo: Alvo): Canal[] {
  const { publico, preferencias, telefone, email, aparelhos } = alvo;
  if (publico !== 'membro') return so([['email', email]]);
  // O resumo é opcional de ponta a ponta (RF-52).
  if (modelo === 'resumo_diario') return so([['email', email && preferencias.resumoDiario]]);
  const soEmail = SO_EMAIL.includes(modelo);
  const canais = so([
    ['whatsapp', MODELOS_NO_WHATSAPP.includes(modelo) && preferencias.whatsapp && telefone],
    ['email', email && (preferencias.email || MODELOS_SEMPRE_POR_EMAIL.includes(modelo))],
    ['push', !soEmail && preferencias.push && aparelhos],
  ]);
  // Quem desligou tudo ainda recebe por e-mail: nenhum interessado se perde.
  return canais.length === 0 && email ? ['email'] : canais;
}

/** WhatsApp planejado e não entregue: e-mail e notificação saem, ainda que desligados (RF-52). */
export function canaisDeReserva(alvo: Alvo): Canal[] {
  return so([
    ['email', alvo.email],
    ['push', alvo.aparelhos],
  ]);
}
