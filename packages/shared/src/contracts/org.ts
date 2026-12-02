// Organização, pessoas e vínculos (PRD §2, §11.1, RF-60).
import { z } from 'zod';

import {
  AssetUrl,
  Creci,
  CreciF,
  Email,
  HttpUrl,
  Id,
  PersonName,
  PhoneBr,
  StorageKey,
  text,
  Timestamp,
} from './primitives';

export const OrgType = z.enum(['autonomo', 'imobiliaria']);
export type OrgType = z.infer<typeof OrgType>;
export const LeadRoutingRule = z.enum(['responsavel', 'rodizio']);
export type LeadRoutingRule = z.infer<typeof LeadRoutingRule>;
export const AccountStatus = z.enum([
  'em_validacao',
  'teste',
  'ativa',
  'inadimplente',
  'cancelada',
  'suspensa',
]);
export type AccountStatus = z.infer<typeof AccountStatus>;
export const MemberRole = z.enum(['owner', 'admin', 'corretor', 'assistente']);
export type MemberRole = z.infer<typeof MemberRole>;

/** Subdomínio da vitrine: `{slug}.imobiliary.com.br`. */
export const OrgSlug = z
  .string()
  .min(3, 'Use pelo menos 3 caracteres')
  .max(63, 'Use no máximo 63 caracteres')
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use letras minúsculas, números e hífen');

export const BIO_MAX = 280;

const bairrosAtendidos = z.array(text(80)).max(50);
export const SocialLinks = z.strictObject({
  instagram: HttpUrl.optional(),
  facebook: HttpUrl.optional(),
  youtube: HttpUrl.optional(),
  tiktok: HttpUrl.optional(),
  linkedin: HttpUrl.optional(),
  site: HttpUrl.optional(),
});
export type SocialLinks = z.infer<typeof SocialLinks>;

const creciMatchesType = (org: { tipo: OrgType; creci: Creci }) =>
  org.creci.tipo === (org.tipo === 'imobiliaria' ? 'J' : 'F');
const creciTypeError = { path: ['creci', 'tipo'], error: 'Tipo de CRECI não combina com a conta' };

export const Org = z
  .object({
    id: Id,
    tipo: OrgType,
    nome: text(120, 2),
    nomeVitrine: text(80, 2),
    slug: OrgSlug,
    creci: Creci,
    creciValidadoEm: Timestamp.nullable(),
    logo: StorageKey.nullable(),
    marcaDagua: z.boolean(),
    regraLeads: LeadRoutingRule,
    corretorVeCarteira: z.boolean(),
    beta: z.boolean(),
    planoId: Id.nullable(),
    statusConta: AccountStatus,
  })
  .refine(creciMatchesType, creciTypeError);
export type Org = z.infer<typeof Org>;

/** Cabeçalho da vitrine (RF-03). */
export const OrgPublic = z
  .strictObject({
    slug: OrgSlug,
    tipo: OrgType,
    nomeVitrine: text(80, 2),
    logoUrl: AssetUrl.nullable(),
    creci: Creci,
    /** Modo demonstração: a tela mostra o selo "Exemplo" (RF-06). */
    exemplo: z.boolean(),
  })
  .refine(creciMatchesType, creciTypeError);
export type OrgPublic = z.infer<typeof OrgPublic>;

export const Membership = z.object({
  orgId: Id,
  userId: Id,
  papel: MemberRole,
  ativo: z.boolean(),
  rodizio: z.boolean(),
});
export type Membership = z.infer<typeof Membership>;

export const User = z.object({
  id: Id,
  nome: PersonName,
  email: Email,
  telefone: PhoneBr.nullable(),
  creci: CreciF.nullable(),
  avatar: StorageKey.nullable(),
  bio: text(BIO_MAX, 0).nullable(),
  bairrosAtendidos,
  redes: SocialLinks,
  avisoWhatsappOptin: z.boolean(),
});
export type User = z.infer<typeof User>;

const brokerShape = { nome: PersonName, fotoUrl: AssetUrl.nullable(), creci: CreciF };

/** Corretor responsável, como aparece na ficha (RF-15, RF-71). */
export const BrokerPublic = z.strictObject(brokerShape);
export type BrokerPublic = z.infer<typeof BrokerPublic>;

/** Perfil público do corretor (RF-60). Só contatos que ele escolheu publicar. */
export const BrokerProfilePublic = z.strictObject({
  ...brokerShape,
  bio: text(BIO_MAX, 0).nullable(),
  bairrosAtendidos,
  telefone: PhoneBr.nullable(),
  email: Email.nullable(),
  redes: SocialLinks,
});
export type BrokerProfilePublic = z.infer<typeof BrokerProfilePublic>;
