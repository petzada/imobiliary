// `admin.*` (E16): admin da plataforma, com 2FA e auditoria. RF-90 a RF-95.
import { z } from 'zod';

import { ReportReason } from '../api/public';
import { MunicipalityCoverage } from '../map';
import { AccountStatus, Org, OrgSlug, OrgType } from '../org';
import { CodigoIbge, Creci, HttpUrl, Id, Money, text, Timestamp } from '../primitives';
import { fnFactory, ListingRef, NoInput, pageInput, paginated, Total } from './common';
import { Plan, SubscriptionStatus } from './billing';

const fn = fnFactory('E16');

export const CreciQueueItem = z.strictObject({
  orgId: Id,
  nome: Org.shape.nome,
  tipo: OrgType,
  creci: Creci,
  solicitadoEm: Timestamp,
  /** Passou de 1 dia útil (D24). */
  atrasado: z.boolean(),
  /** Busca pública do CRECI da UF. */
  buscaUrl: HttpUrl,
});

export const AdminOrg = z.strictObject({
  orgId: Id,
  nome: Org.shape.nome,
  slug: OrgSlug,
  tipo: OrgType,
  creci: Creci,
  statusConta: AccountStatus,
  plano: Plan.nullable(),
  pagamento: SubscriptionStatus.nullable(),
  imoveis: Total,
  municipiosSemCobertura: Total,
  ultimoAcessoEm: Timestamp.nullable(),
  beta: z.boolean(),
});
export type AdminOrg = z.infer<typeof AdminOrg>;

export const ReportStatus = z.enum(['aberta', 'resolvida', 'arquivada']);
export type ReportStatus = z.infer<typeof ReportStatus>;
export const ModerationAction = z.enum([
  'arquivar',
  'pedir_correcao',
  'pausar_anuncio',
  'suspender_organizacao',
]);
export type ModerationAction = z.infer<typeof ModerationAction>;

export const AdminReport = z.strictObject({
  id: Id,
  orgId: Id,
  imovel: ListingRef,
  motivo: ReportReason,
  detalhe: z.string().nullable(),
  status: ReportStatus,
  criadoEm: Timestamp,
});

export const AdminReportsInput = z.discriminatedUnion('operacao', [
  z.strictObject({ operacao: z.literal('listar'), status: ReportStatus.optional(), ...pageInput }),
  z.strictObject({
    operacao: z.literal('decidir'),
    reportId: Id,
    acao: ModerationAction,
    motivo: text(500),
  }),
]);

export const WhatsappStatus = z.strictObject({
  estado: z.enum(['conectado', 'conectando', 'desconectado']),
  desde: Timestamp,
});

export const adminFns = {
  creciQueue: fn('plataforma', z.strictObject(pageInput), paginated(CreciQueueItem)),
  creciDecide: fn(
    'plataforma',
    z.discriminatedUnion('decisao', [
      z.strictObject({ orgId: Id, decisao: z.literal('aprovado') }),
      z.strictObject({ orgId: Id, decisao: z.literal('recusado'), motivo: text(500) }),
    ]),
    z.strictObject({ orgId: Id, statusConta: AccountStatus }),
  ),
  orgs: fn(
    'plataforma',
    z.strictObject({ busca: text(100, 0).optional(), orgId: Id.optional(), ...pageInput }),
    paginated(AdminOrg),
  ),
  /** Sem `support_grant` válido: erro `suporte_nao_autorizado`. */
  enterSupport: fn(
    'plataforma',
    z.strictObject({ orgId: Id }),
    z.strictObject({ orgId: Id, expiraEm: Timestamp }),
  ),
  /** Lista; em `decidir`, devolve a denúncia já atualizada. */
  reports: fn('plataforma', AdminReportsInput, paginated(AdminReport)),
  coverage: fn(
    'plataforma',
    NoInput,
    z.strictObject({ municipios: z.array(MunicipalityCoverage) }),
  ),
  reprocessCoverage: fn(
    'plataforma',
    z.strictObject({ codigoIbge: CodigoIbge }),
    MunicipalityCoverage,
  ),
  whatsappStatus: fn('plataforma', NoInput, WhatsappStatus),
  aiCosts: fn(
    'plataforma',
    z.strictObject({
      mes: z
        .string()
        .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
        .optional(),
    }),
    z.strictObject({
      mes: z.string(),
      totalUsd: Money,
      organizacoes: z.array(
        z.strictObject({
          orgId: Id,
          nome: Org.shape.nome,
          textos: Total,
          custoUsd: Money,
          alerta: z.boolean(),
        }),
      ),
    }),
  ),
  setBeta: fn(
    'plataforma',
    z.strictObject({ orgId: Id, beta: z.boolean() }),
    z.strictObject({ orgId: Id, beta: z.boolean() }),
  ),
};
