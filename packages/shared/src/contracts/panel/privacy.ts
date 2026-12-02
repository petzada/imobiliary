// `privacy.*` (E18): o controlador resolve no painel os pedidos do titular (E18-02, RNF-32,
// ADR 0003). Respostas têm dados pessoais: não registrar em log.
import { z } from 'zod';

import { PrivacyRequestType } from '../api/public';
import { Email, Id, PersonName, PhoneBr, text, Timestamp } from '../primitives';
import { CsvFile, fnFactory, pageInput, paginated } from './common';
import { LeadSummary } from './leads';

const fn = fnFactory('E18');

/** Pedido ainda sem verificação não chega ao painel. */
export const PrivacyRequestStatus = z.enum(['aberto', 'resolvido', 'recusado']);
export type PrivacyRequestStatus = z.infer<typeof PrivacyRequestStatus>;

export const PrivacyRequestItem = z.strictObject({
  id: Id,
  tipo: PrivacyRequestType,
  status: PrivacyRequestStatus,
  criadoEm: Timestamp,
  prazoEm: Timestamp,
  resolvidoEm: Timestamp.nullable(),
  /** Registros desta organização com o contato do pedido. */
  leads: z.array(LeadSummary),
});
export type PrivacyRequestItem = z.infer<typeof PrivacyRequestItem>;

export const PrivacyResolveInput = z.discriminatedUnion('decisao', [
  z.strictObject({
    requestId: Id,
    decisao: z.literal('resolvido'),
    /** Só em pedido de correção. */
    correcao: z
      .strictObject({
        nome: PersonName.optional(),
        telefone: PhoneBr.optional(),
        email: Email.optional(),
      })
      .optional(),
  }),
  z.strictObject({ requestId: Id, decisao: z.literal('recusado'), motivo: text(500) }),
]);

export const privacyFns = {
  list: fn(
    'gestor',
    z.strictObject({ status: PrivacyRequestStatus.optional(), ...pageInput }),
    paginated(PrivacyRequestItem),
  ),
  /** Resolver um pedido de exclusão anonimiza os leads e o histórico deles. */
  resolve: fn(
    'gestor',
    PrivacyResolveInput,
    z.strictObject({
      pedido: PrivacyRequestItem,
      /** Dados do titular, em pedidos de acesso e portabilidade. */
      arquivo: CsvFile.nullable(),
    }),
  ),
};
