// Tabelas do Better Auth (D11) com os campos adicionais do PRD §11.1.
// As chaves das tabelas internas seguem os nomes do Better Auth; as entidades do domínio
// usam nomes em português e são mapeadas em `../auth.ts`.
import type { SocialLinks } from '@imobiliary/shared/contracts';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { atualizadoEm, criadoEm, id, momento } from './columns';
import { conviteStatus, creciTipo, orgTipo, papel, regraLeads, statusConta } from './enums';

export const user = pgTable(
  'user',
  {
    id: id(),
    nome: text('nome').notNull(),
    email: text('email').notNull().unique(),
    emailVerificado: boolean('email_verificado').notNull().default(false),
    avatar: text('avatar'),
    telefone: text('telefone'),
    creci: text('creci'),
    creciUf: text('creci_uf'),
    bio: text('bio'),
    bairrosAtendidos: text('bairros_atendidos')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    redes: jsonb('redes').$type<SocialLinks>().notNull().default({}),
    avisoWhatsappOptin: boolean('aviso_whatsapp_optin').notNull().default(false),
    preferenciasNotificacao: jsonb('preferencias_notificacao').$type<Record<string, unknown>>(),
    twoFactorEnabled: boolean('two_factor_enabled').notNull().default(false),
    adminPlataforma: boolean('admin_plataforma').notNull().default(false),
    criadoEm: criadoEm(),
    atualizadoEm: atualizadoEm(),
  },
  (t) => [check('user_bio_tamanho', sql`char_length(${t.bio}) <= 280`)],
);

const userId = () =>
  text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' });

export const session = pgTable(
  'session',
  {
    id: id(),
    userId: userId(),
    token: text('token').notNull().unique(),
    expiresAt: momento('expires_at').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    activeOrganizationId: text('active_organization_id'),
    createdAt: momento('created_at').notNull().defaultNow(),
    updatedAt: momento('updated_at').notNull().defaultNow(),
  },
  (t) => [index('session_user_idx').on(t.userId)],
);

export const account = pgTable(
  'account',
  {
    id: id(),
    userId: userId(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: momento('access_token_expires_at'),
    refreshTokenExpiresAt: momento('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: momento('created_at').notNull().defaultNow(),
    updatedAt: momento('updated_at').notNull().defaultNow(),
  },
  (t) => [
    index('account_user_idx').on(t.userId),
    uniqueIndex('account_provedor_uq').on(t.providerId, t.accountId),
  ],
);

export const verification = pgTable(
  'verification',
  {
    id: id(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: momento('expires_at').notNull(),
    createdAt: momento('created_at').notNull().defaultNow(),
    updatedAt: momento('updated_at').notNull().defaultNow(),
  },
  (t) => [index('verification_identifier_idx').on(t.identifier)],
);

export const twoFactor = pgTable(
  'two_factor',
  {
    id: id(),
    userId: userId(),
    secret: text('secret').notNull(),
    backupCodes: text('backup_codes').notNull(),
    verified: boolean('verified').notNull().default(true),
    failedVerificationCount: integer('failed_verification_count').notNull().default(0),
    lockedUntil: momento('locked_until'),
  },
  (t) => [index('two_factor_user_idx').on(t.userId), index('two_factor_secret_idx').on(t.secret)],
);

/** Limite de tentativas do Better Auth (Workers não guardam estado em memória). */
export const rateLimit = pgTable('rate_limit', {
  id: id(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
});

/** Raiz do tenant. */
export const organization = pgTable('organization', {
  id: id(),
  tipo: orgTipo('tipo').notNull().default('autonomo'),
  nome: text('nome').notNull(),
  nomeVitrine: text('nome_vitrine'),
  slug: text('slug').notNull().unique(),
  creciNumero: text('creci_numero'),
  creciUf: text('creci_uf'),
  creciTipo: creciTipo('creci_tipo'),
  creciValidadoEm: momento('creci_validado_em'),
  logo: text('logo'),
  marcaDagua: boolean('marca_dagua').notNull().default(false),
  regraLeads: regraLeads('regra_leads').notNull().default('responsavel'),
  corretorVeCarteira: boolean('corretor_ve_carteira').notNull().default(false),
  beta: boolean('beta').notNull().default(false),
  planoId: text('plano_id'),
  statusConta: statusConta('status_conta').notNull().default('em_validacao'),
  testeTerminaEm: momento('teste_termina_em'),
  importFeedUrl: text('import_feed_url'),
  metadata: text('metadata'),
  criadoEm: criadoEm(),
  atualizadoEm: atualizadoEm(),
});

export const orgId = () =>
  text('org_id')
    .notNull()
    .references(() => organization.id, { onDelete: 'cascade' });

export const membership = pgTable(
  'membership',
  {
    id: id(),
    orgId: orgId(),
    userId: userId(),
    papel: papel('papel').notNull().default('corretor'),
    ativo: boolean('ativo').notNull().default(true),
    rodizio: boolean('rodizio').notNull().default(false),
    criadoEm: criadoEm(),
  },
  (t) => [
    uniqueIndex('membership_org_user_uq').on(t.orgId, t.userId),
    index('membership_user_idx').on(t.userId),
  ],
);

export const invitation = pgTable(
  'invitation',
  {
    id: id(),
    orgId: orgId(),
    email: text('email').notNull(),
    papel: papel('papel').notNull().default('corretor'),
    token: text('token').unique(),
    status: conviteStatus('status').notNull().default('pending'),
    expiraEm: momento('expira_em').notNull(),
    convidadoPor: text('convidado_por')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    criadoEm: criadoEm(),
  },
  (t) => [index('invitation_org_idx').on(t.orgId), index('invitation_email_idx').on(t.email)],
);
