// Domínios, importação/exportação, IA, cobrança, avisos, auditoria, LGPD e uso.
import { sql } from 'drizzle-orm';
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { orgId, organization, user } from './auth';
import { atualizadoEm, criadoEm, id, momento } from './columns';
import {
  aiTipo,
  assinaturaStatus,
  avisoCanal,
  avisoStatus,
  cobrancaCiclo,
  consentimentoFinalidade,
  creciDecisao,
  dominioStatus,
  dominioTipo,
  eventoUso,
  exportTipo,
  faturaStatus,
  feedFormato,
  formaPagamento,
  importItemStatus,
  importOrigem,
  jobStatus,
  pedidoTitularStatus,
  pedidoTitularTipo,
  plano,
  titularTipo,
} from './enums';
import { lead } from './leads';
import { listing } from './listings';

const orgOpcional = () => text('org_id').references(() => organization.id, { onDelete: 'cascade' });
const usuario = (name: string) => text(name).references(() => user.id, { onDelete: 'set null' });
const dados = (name: string) => jsonb(name).$type<Record<string, unknown>>();

export const domain = pgTable(
  'domain',
  {
    id: id(),
    orgId: orgId(),
    host: text('host').notNull().unique(),
    tipo: dominioTipo('tipo').notNull(),
    statusSsl: dominioStatus('status_ssl').notNull().default('pendente'),
    erroMotivo: text('erro_motivo'),
    cfHostnameId: text('cf_hostname_id'),
    verificacao: dados('verificacao'),
    verificadoEm: momento('verificado_em'),
    criadoEm: criadoEm(),
    atualizadoEm: atualizadoEm(),
  },
  (t) => [
    index('domain_org_idx').on(t.orgId),
    // Um domínio próprio por organização no MVP (E17-01).
    uniqueIndex('domain_proprio_uq')
      .on(t.orgId)
      .where(sql`${t.tipo} = 'proprio'`),
  ],
);

export const importJob = pgTable(
  'import_job',
  {
    id: id(),
    orgId: orgId(),
    criadoPor: usuario('criado_por'),
    origem: importOrigem('origem').notNull(),
    status: jobStatus('status').notNull().default('pendente'),
    url: text('url'),
    r2Key: text('r2_key'),
    total: integer('total').notNull().default(0),
    importados: integer('importados').notNull().default(0),
    erros: jsonb('erros').$type<unknown[]>(),
    criadoEm: criadoEm(),
    concluidoEm: momento('concluido_em'),
  },
  (t) => [
    unique('import_job_id_org_uq').on(t.id, t.orgId),
    index('import_job_org_idx').on(t.orgId, t.criadoEm),
  ],
);

export const importItem = pgTable(
  'import_item',
  {
    id: id(),
    orgId: orgId(),
    jobId: text('job_id').notNull(),
    listingId: text('listing_id'),
    idExterno: text('id_externo'),
    linha: integer('linha'),
    status: importItemStatus('status').notNull(),
    erros: jsonb('erros').$type<unknown[]>(),
    criadoEm: criadoEm(),
  },
  (t) => [
    foreignKey({
      name: 'import_item_job_fk',
      columns: [t.jobId, t.orgId],
      foreignColumns: [importJob.id, importJob.orgId],
    }).onDelete('cascade'),
    // "set null" limitado a `listing_id` na migração.
    foreignKey({
      name: 'import_item_listing_fk',
      columns: [t.listingId, t.orgId],
      foreignColumns: [listing.id, listing.orgId],
    }).onDelete('set null'),
    index('import_item_job_idx').on(t.jobId),
  ],
);

export const feedExport = pgTable(
  'feed_export',
  {
    id: id(),
    orgId: orgId(),
    formato: feedFormato('formato').notNull().default('vrsync'),
    token: text('token').notNull().unique(),
    ultimaGeracao: momento('ultima_geracao'),
    criadoEm: criadoEm(),
  },
  (t) => [unique('feed_export_org_formato_uq').on(t.orgId, t.formato)],
);

export const exportJob = pgTable(
  'export_job',
  {
    id: id(),
    orgId: orgId(),
    criadoPor: usuario('criado_por'),
    tipo: exportTipo('tipo').notNull(),
    status: jobStatus('status').notNull().default('pendente'),
    r2Key: text('r2_key'),
    erro: text('erro'),
    expiraEm: momento('expira_em'),
    criadoEm: criadoEm(),
    concluidoEm: momento('concluido_em'),
  },
  (t) => [index('export_job_org_idx').on(t.orgId, t.criadoEm)],
);

export const aiJob = pgTable(
  'ai_job',
  {
    id: id(),
    orgId: orgId(),
    userId: usuario('user_id'),
    listingId: text('listing_id'),
    tipo: aiTipo('tipo').notNull(),
    modelo: text('modelo').notNull(),
    promptVersao: text('prompt_versao'),
    tokensEntrada: integer('tokens_entrada').notNull().default(0),
    tokensSaida: integer('tokens_saida').notNull().default(0),
    /** Em dólares (teto D27). */
    custoEstimado: numeric('custo_estimado', { precision: 12, scale: 6, mode: 'number' })
      .notNull()
      .default(0),
    status: jobStatus('status').notNull().default('pendente'),
    resultado: dados('resultado'),
    erro: text('erro'),
    criadoEm: criadoEm(),
    concluidoEm: momento('concluido_em'),
  },
  (t) => [
    // "set null" limitado a `listing_id` na migração: o custo continua contado.
    foreignKey({
      name: 'ai_job_listing_fk',
      columns: [t.listingId, t.orgId],
      foreignColumns: [listing.id, listing.orgId],
    }).onDelete('set null'),
    index('ai_job_org_idx').on(t.orgId, t.criadoEm),
    index('ai_job_listing_idx').on(t.listingId),
  ],
);

// Cobrança é registro fiscal: a organização não pode ser apagada junto (restrict).
const orgCobranca = () =>
  text('org_id')
    .notNull()
    .references(() => organization.id, { onDelete: 'restrict' });

export const subscription = pgTable(
  'subscription',
  {
    id: id(),
    orgId: orgCobranca(),
    asaasId: text('asaas_id').unique(),
    asaasClienteId: text('asaas_cliente_id'),
    plano: plano('plano').notNull(),
    ciclo: cobrancaCiclo('ciclo').notNull().default('mensal'),
    formaPagamento: formaPagamento('forma_pagamento'),
    assentos: integer('assentos').notNull().default(1),
    status: assinaturaStatus('status').notNull().default('pendente'),
    valor: numeric('valor', { precision: 12, scale: 2, mode: 'number' }).notNull(),
    vencimento: date('vencimento', { mode: 'string' }),
    periodoFim: momento('periodo_fim'),
    canceladoEm: momento('cancelado_em'),
    cancelamentoMotivo: text('cancelamento_motivo'),
    criadoEm: criadoEm(),
    atualizadoEm: atualizadoEm(),
  },
  (t) => [
    unique('subscription_id_org_uq').on(t.id, t.orgId),
    index('subscription_org_idx').on(t.orgId),
  ],
);

export const invoice = pgTable(
  'invoice',
  {
    id: id(),
    orgId: orgCobranca(),
    subscriptionId: text('subscription_id').notNull(),
    asaasId: text('asaas_id').unique(),
    status: faturaStatus('status').notNull().default('pendente'),
    valor: numeric('valor', { precision: 12, scale: 2, mode: 'number' }).notNull(),
    vencimento: date('vencimento', { mode: 'string' }).notNull(),
    pagoEm: momento('pago_em'),
    urlFatura: text('url_fatura'),
    urlNfse: text('url_nfse'),
    /** Cada cobrança pode ter a sua (o contrato `Invoice` a expõe). */
    formaPagamento: formaPagamento('forma_pagamento'),
    criadoEm: criadoEm(),
    atualizadoEm: atualizadoEm(),
  },
  (t) => [
    foreignKey({
      name: 'invoice_subscription_fk',
      columns: [t.subscriptionId, t.orgId],
      foreignColumns: [subscription.id, subscription.orgId],
    }).onDelete('restrict'),
    index('invoice_org_idx').on(t.orgId, t.vencimento),
  ],
);

/** Idempotência dos webhooks (§10.5.3). */
export const webhookEvent = pgTable(
  'webhook_event',
  {
    id: id(),
    fonte: text('fonte').notNull(),
    eventoId: text('evento_id').notNull(),
    recebidoEm: momento('recebido_em').notNull().defaultNow(),
    processadoEm: momento('processado_em'),
  },
  (t) => [unique('webhook_event_uq').on(t.fonte, t.eventoId)],
);

/** Sobrevive à exclusão da organização e do usuário: sem chaves estrangeiras (RNF-25). */
export const auditLog = pgTable(
  'audit_log',
  {
    id: id(),
    orgId: text('org_id'),
    atorId: text('ator_id'),
    acao: text('acao').notNull(),
    alvo: text('alvo'),
    dados: dados('dados'),
    ipHash: text('ip_hash'),
    criadoEm: criadoEm(),
  },
  (t) => [index('audit_log_org_idx').on(t.orgId, t.criadoEm)],
);

export const notification = pgTable(
  'notification',
  {
    id: id(),
    // Nulos nos avisos da plataforma (sem organização) ou ao visitante (sem usuário).
    orgId: orgOpcional(),
    userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
    leadId: text('lead_id'),
    canal: avisoCanal('canal').notNull(),
    tipo: text('tipo').notNull(),
    status: avisoStatus('status').notNull().default('pendente'),
    tentativas: integer('tentativas').notNull().default(0),
    erro: text('erro'),
    externoId: text('externo_id'),
    dados: dados('dados'),
    criadoEm: criadoEm(),
    enviadoEm: momento('enviado_em'),
  },
  (t) => [
    // "set null" limitado a `lead_id` na migração.
    foreignKey({
      name: 'notification_lead_fk',
      columns: [t.leadId, t.orgId],
      foreignColumns: [lead.id, lead.orgId],
    }).onDelete('set null'),
    index('notification_org_idx').on(t.orgId, t.criadoEm),
    index('notification_user_idx').on(t.userId, t.criadoEm),
    index('notification_status_idx').on(t.status),
    index('notification_externo_idx').on(t.externoId),
  ],
);

export const pushSubscription = pgTable(
  'push_subscription',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull().unique(),
    chaves: jsonb('chaves').$type<{ p256dh: string; auth: string }>().notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [index('push_subscription_user_idx').on(t.userId)],
);

export const creciReview = pgTable(
  'creci_review',
  {
    id: id(),
    orgId: orgId(),
    revisorId: usuario('revisor_id'),
    decisao: creciDecisao('decisao').notNull(),
    motivo: text('motivo'),
    criadoEm: criadoEm(),
  },
  (t) => [index('creci_review_org_idx').on(t.orgId, t.criadoEm)],
);

export const consent = pgTable(
  'consent',
  {
    id: id(),
    orgId: orgOpcional(),
    titularTipo: titularTipo('titular_tipo').notNull(),
    titularId: text('titular_id').notNull(),
    finalidade: consentimentoFinalidade('finalidade').notNull(),
    textoVersao: text('texto_versao').notNull(),
    concedidoEm: momento('concedido_em').notNull().defaultNow(),
    revogadoEm: momento('revogado_em'),
    ipHash: text('ip_hash'),
  },
  (t) => [
    index('consent_titular_idx').on(t.titularTipo, t.titularId),
    index('consent_org_idx').on(t.orgId),
    // Só o HMAC (`hashIp`): um IP em claro é recusado pelo banco.
    check('consent_ip_hash_chk', sql`${t.ipHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

export const privacyRequest = pgTable(
  'privacy_request',
  {
    id: id(),
    orgId: orgOpcional(),
    contatoHash: text('contato_hash').notNull(),
    tipo: pedidoTitularTipo('tipo').notNull(),
    status: pedidoTitularStatus('status').notNull().default('aguardando_verificacao'),
    codigoHash: text('codigo_hash'),
    codigoExpiraEm: momento('codigo_expira_em'),
    tentativas: integer('tentativas').notNull().default(0),
    prazoEm: momento('prazo_em'),
    resolvidoEm: momento('resolvido_em'),
    criadoEm: criadoEm(),
  },
  (t) => [
    index('privacy_request_contato_idx').on(t.contatoHash),
    index('privacy_request_org_idx').on(t.orgId, t.status),
  ],
);

export const supportGrant = pgTable(
  'support_grant',
  {
    id: id(),
    orgId: orgId(),
    concedidoPor: text('concedido_por')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    expiraEm: momento('expira_em').notNull(),
    revogadoEm: momento('revogado_em'),
    criadoEm: criadoEm(),
  },
  (t) => [index('support_grant_org_idx').on(t.orgId, t.expiraEm)],
);

/** Agregados sem identificar visitante (D28). */
export const usageDaily = pgTable(
  'usage_daily',
  {
    id: id(),
    orgId: orgId(),
    listingId: text('listing_id'),
    dia: date('dia', { mode: 'string' }).notNull(),
    evento: eventoUso('evento').notNull(),
    total: integer('total').notNull().default(0),
  },
  (t) => [
    foreignKey({
      name: 'usage_daily_listing_fk',
      columns: [t.listingId, t.orgId],
      foreignColumns: [listing.id, listing.orgId],
    }).onDelete('cascade'),
    unique('usage_daily_uq').on(t.orgId, t.listingId, t.dia, t.evento).nullsNotDistinct(),
  ],
);

export const featureFlag = pgTable(
  'feature_flag',
  {
    id: id(),
    chave: text('chave').notNull(),
    orgId: orgOpcional(),
    valor: jsonb('valor').notNull(),
    atualizadoEm: atualizadoEm(),
  },
  (t) => [unique('feature_flag_uq').on(t.chave, t.orgId).nullsNotDistinct()],
);
