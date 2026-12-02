// Leads, visitas, desbloqueio de localização e denúncias (dados pessoais).
import type { Utm } from '@imobiliary/shared/contracts';
import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  unique,
} from 'drizzle-orm/pg-core';
import { orgId, user } from './auth';
import { atualizadoEm, criadoEm, horaMinuto, id, momento } from './columns';
import {
  denunciaMotivo,
  denunciaStatus,
  leadEventoTipo,
  leadOrigem,
  leadStatus,
  visitaPeriodo,
  visitaStatus,
} from './enums';
import { listing } from './listings';

// Imóvel com lead, visita ou desbloqueio não pode ser apagado (chave sem ação): a prova de
// apresentação e o histórico ficam; a lixeira é `listing.excluido_em`.

export const lead = pgTable(
  'lead',
  {
    id: id(),
    orgId: orgId(),
    listingId: text('listing_id').notNull(),
    // Nome e telefone ficam nulos no lead de WhatsApp (E11-01) e após anonimização.
    nome: text('nome'),
    telefone: text('telefone'),
    email: text('email'),
    origem: leadOrigem('origem').notNull(),
    utm: jsonb('utm').$type<Utm>().notNull().default({}),
    consentimentoMarketing: boolean('consentimento_marketing').notNull().default(false),
    consentimentoTextoVersao: text('consentimento_texto_versao'),
    ipHash: text('ip_hash'),
    status: leadStatus('status').notNull().default('novo'),
    atribuidoA: text('atribuido_a').references(() => user.id, { onDelete: 'set null' }),
    ultimoContatoEm: momento('ultimo_contato_em').notNull().defaultNow(),
    anonimizadoEm: momento('anonimizado_em'),
    criadoEm: criadoEm(),
    atualizadoEm: atualizadoEm(),
  },
  (t) => [
    unique('lead_id_org_uq').on(t.id, t.orgId),
    foreignKey({
      name: 'lead_listing_fk',
      columns: [t.listingId, t.orgId],
      foreignColumns: [listing.id, listing.orgId],
    }),
    index('lead_org_criado_idx').on(t.orgId, t.criadoEm),
    index('lead_org_status_idx').on(t.orgId, t.status),
    index('lead_listing_idx').on(t.listingId),
    index('lead_atribuido_idx').on(t.atribuidoA),
    index('lead_retencao_idx').on(t.ultimoContatoEm),
  ],
);

const leadFk = (name: string, columns: Parameters<typeof foreignKey>[0]['columns']) =>
  foreignKey({ name, columns, foreignColumns: [lead.id, lead.orgId] }).onDelete('cascade');

export const leadEvent = pgTable(
  'lead_event',
  {
    id: id(),
    orgId: orgId(),
    leadId: text('lead_id').notNull(),
    tipo: leadEventoTipo('tipo').notNull(),
    autorId: text('autor_id').references(() => user.id, { onDelete: 'set null' }),
    nota: text('nota'),
    dados: jsonb('dados').$type<Record<string, unknown>>(),
    criadoEm: criadoEm(),
  },
  (t) => [
    leadFk('lead_event_lead_fk', [t.leadId, t.orgId]),
    index('lead_event_lead_idx').on(t.leadId, t.criadoEm),
  ],
);

export const visit = pgTable(
  'visit',
  {
    id: id(),
    orgId: orgId(),
    leadId: text('lead_id').notNull(),
    listingId: text('listing_id').notNull(),
    data: date('data', { mode: 'string' }).notNull(),
    periodo: visitaPeriodo('periodo').notNull(),
    /** Hora combinada pelo corretor, no fuso de São Paulo (RF-55). */
    horario: horaMinuto('horario'),
    status: visitaStatus('status').notNull().default('solicitada'),
    tokenConfirmacao: text('token_confirmacao').unique(),
    confirmadoEm: momento('confirmado_em'),
    criadoEm: criadoEm(),
    atualizadoEm: atualizadoEm(),
  },
  (t) => [
    leadFk('visit_lead_fk', [t.leadId, t.orgId]),
    foreignKey({
      name: 'visit_listing_fk',
      columns: [t.listingId, t.orgId],
      foreignColumns: [listing.id, listing.orgId],
    }),
    index('visit_org_data_idx').on(t.orgId, t.data),
    index('visit_lead_idx').on(t.leadId),
  ],
);

export const locationUnlock = pgTable(
  'location_unlock',
  {
    id: id(),
    orgId: orgId(),
    listingId: text('listing_id').notNull(),
    leadId: text('lead_id').notNull(),
    sessaoHash: text('sessao_hash').notNull(),
    ipHash: text('ip_hash'),
    liberadoEm: momento('liberado_em').notNull().defaultNow(),
  },
  (t) => [
    leadFk('location_unlock_lead_fk', [t.leadId, t.orgId]),
    foreignKey({
      name: 'location_unlock_listing_fk',
      columns: [t.listingId, t.orgId],
      foreignColumns: [listing.id, listing.orgId],
    }),
    index('location_unlock_sessao_idx').on(t.listingId, t.sessaoHash),
    index('location_unlock_lead_idx').on(t.leadId),
    index('location_unlock_ip_idx').on(t.ipHash, t.liberadoEm),
  ],
);

export const report = pgTable(
  'report',
  {
    id: id(),
    orgId: orgId(),
    listingId: text('listing_id'),
    motivo: denunciaMotivo('motivo').notNull(),
    detalhe: text('detalhe'),
    status: denunciaStatus('status').notNull().default('aberta'),
    resolucao: text('resolucao'),
    resolvidoPor: text('resolvido_por').references(() => user.id, { onDelete: 'set null' }),
    ipHash: text('ip_hash'),
    criadoEm: criadoEm(),
    resolvidoEm: momento('resolvido_em'),
  },
  (t) => [
    // "set null" limitado a `listing_id` na migração (o Drizzle não expressa a coluna).
    foreignKey({
      name: 'report_listing_fk',
      columns: [t.listingId, t.orgId],
      foreignColumns: [listing.id, listing.orgId],
    }).onDelete('set null'),
    index('report_status_idx').on(t.status, t.criadoEm),
    index('report_org_idx').on(t.orgId),
    index('report_listing_idx')
      .on(t.listingId)
      .where(sql`${t.listingId} IS NOT NULL`),
  ],
);
