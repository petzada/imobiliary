// `team.*` (E12): convites, assentos e distribuição de leads (RF-70, RF-72, RF-74).
import { z } from 'zod';

import { LeadRoutingRule, MemberRole, Membership } from '../org';
import { CreciF, Email, Id, Timestamp } from '../primitives';
import { fnFactory, Total } from './common';

const fn = fnFactory('E12');

export const INVITATION_DAYS = 7;
export const MIN_SEATS_AGENCY = 2;

/** Valores do plugin de organizações do Better Auth. Vencido se deduz de `expiraEm`. */
export const InvitationStatus = z.enum(['pending', 'accepted', 'rejected', 'canceled']);
export type InvitationStatus = z.infer<typeof InvitationStatus>;

export const Invitation = z.strictObject({
  id: Id,
  email: Email,
  papel: MemberRole,
  status: InvitationStatus,
  expiraEm: Timestamp,
});
export type Invitation = z.infer<typeof Invitation>;

export const RoutingRule = z
  .strictObject({ regra: LeadRoutingRule, rodizioUserIds: z.array(Id).max(200) })
  .refine((rule) => rule.regra !== 'rodizio' || rule.rodizioUserIds.length > 0, {
    path: ['rodizioUserIds'],
    error: 'Escolha quem participa do rodízio',
  });
export type RoutingRule = z.infer<typeof RoutingRule>;

export const teamFns = {
  invite: fn(
    'gestor',
    z.strictObject({ email: Email, papel: MemberRole.extract(['admin', 'corretor']) }),
    Invitation,
  ),
  /** Quem aceita ainda não é membro; o token veio por e-mail. */
  accept: fn(
    'usuario',
    z.strictObject({ token: z.string().min(8).max(512), creci: CreciF }),
    Membership,
  ),
  remove: fn(
    'gestor',
    z
      .strictObject({ userId: Id, novoResponsavelId: Id })
      .refine((input) => input.userId !== input.novoResponsavelId, {
        path: ['novoResponsavelId'],
        error: 'Escolha outro corretor',
      }),
    z.strictObject({ imoveisReatribuidos: Total }),
  ),
  setRoutingRule: fn('gestor', RoutingRule, RoutingRule),
};
