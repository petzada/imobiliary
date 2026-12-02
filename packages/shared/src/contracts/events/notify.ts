// Corpo de `notify.send`: quem recebe e qual aviso. Só identificadores; o consumidor (E11-04) lê o
// resto do banco e escolhe os canais pelas preferências.
import { z } from 'zod';

import { PrivacyContact, VerificationCode } from '../api/public';
import type { Epic } from '../api/version';
import { CodigoIbge, DateOnly, Id, text, Timestamp } from '../primitives';

export const Recipient = z.discriminatedUnion('tipo', [
  z.strictObject({ tipo: z.literal('usuario'), orgId: Id, userId: Id }),
  z.strictObject({ tipo: z.literal('gestores'), orgId: Id }),
  z.strictObject({ tipo: z.literal('plataforma') }),
  z.strictObject({ tipo: z.literal('visitante'), orgId: Id, leadId: Id }),
  z.strictObject({ tipo: z.literal('convidado'), orgId: Id, invitationId: Id }),
  /** Único com dado pessoal (o banco só guarda o hash): não registrar a mensagem em log. */
  z.strictObject({ tipo: z.literal('titular'), contato: PrivacyContact }),
]);
export type Recipient = z.infer<typeof Recipient>;

const model = <M extends string, S extends z.ZodRawShape>(modelo: M, shape: S) =>
  z.strictObject({ modelo: z.literal(modelo), ...shape });

export const Notice = z.discriminatedUnion('modelo', [
  model('boas_vindas', {}),
  model('creci_aprovado', {}),
  model('creci_recusado', { motivo: text(500) }),
  model('confirmar_disponibilidade', { listingId: Id }),
  model('anuncio_pausado', { listingId: Id }),
  model('mapa_3d_pronto', { codigoIbge: CodigoIbge }),
  model('lead_novo', { leadId: Id, listingId: Id }),
  model('visita_pedida', { visitId: Id }),
  model('visita_confirmacao', { visitId: Id }),
  model('denuncia_recebida', { reportId: Id, listingId: Id }),
  model('resumo_diario', { dia: DateOnly }),
  model('whatsapp_desconectado', { desde: Timestamp }),
  model('convite_equipe', { invitationId: Id }),
  model('importacao_pronta', { importJobId: Id }),
  model('exportacao_pronta', { exportJobId: Id }),
  model('teste_terminando', { diasRestantes: z.int().min(0).max(14) }),
  model('cobranca_atrasada', { invoiceId: Id, diasAtraso: z.int().min(1) }),
  model('vitrine_pausada', {}),
  model('reajuste_anual', { vigenciaEm: DateOnly }),
  model('creci_atrasado', { orgId: Id }),
  model('moderacao', {
    listingId: Id.nullable(),
    acao: z.enum(['pedir_correcao', 'pausar_anuncio', 'suspender_organizacao']),
    motivo: text(500),
  }),
  model('dominio_ativo', { domainId: Id }),
  model('codigo_verificacao', { codigo: VerificationCode }),
  model('pedido_titular', { privacyRequestId: Id }),
]);
export type Notice = z.infer<typeof Notice>;
export type NoticeModel = Notice['modelo'];

/** Quem produz cada aviso (linha `notify.send` do §10.5.5). */
export const NOTICE_PRODUCERS: Record<NoticeModel, Epic> = {
  boas_vindas: 'E09',
  creci_aprovado: 'E09',
  creci_recusado: 'E09',
  confirmar_disponibilidade: 'E10',
  anuncio_pausado: 'E10',
  mapa_3d_pronto: 'E04',
  lead_novo: 'E11',
  visita_pedida: 'E11',
  visita_confirmacao: 'E11',
  denuncia_recebida: 'E11',
  resumo_diario: 'E11',
  whatsapp_desconectado: 'E11',
  convite_equipe: 'E12',
  importacao_pronta: 'E13',
  exportacao_pronta: 'E13',
  teste_terminando: 'E15',
  cobranca_atrasada: 'E15',
  vitrine_pausada: 'E15',
  reajuste_anual: 'E15',
  creci_atrasado: 'E16',
  moderacao: 'E16',
  dominio_ativo: 'E17',
  codigo_verificacao: 'E18',
  pedido_titular: 'E18',
};

export const Notification = z
  .strictObject({ destinatario: Recipient, aviso: Notice })
  .refine(
    ({ destinatario, aviso }) =>
      (destinatario.tipo === 'titular') === (aviso.modelo === 'codigo_verificacao'),
    { path: ['destinatario'], error: 'Código de verificação vai só para o titular' },
  );
export type Notification = z.infer<typeof Notification>;
