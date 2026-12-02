// Duas organizações completas (uma linha em cada tabela), gravadas pelo dono do banco.
import { sql } from 'drizzle-orm';
import * as schema from '../src/schema';
import type { Database } from '../src';

/** Toda tabela com `org_id`. Um teste cobra que a lista bata com o banco. */
export const ORG_TABLES = [
  'ai_job',
  'audit_log',
  'consent',
  'creci_review',
  'domain',
  'export_job',
  'feature_flag',
  'feed_export',
  'import_item',
  'import_job',
  'invitation',
  'invoice',
  'lead',
  'lead_event',
  'listing',
  'listing_nearby',
  'listing_photo',
  'location_unlock',
  'membership',
  'notification',
  'privacy_request',
  'report',
  'subscription',
  'support_grant',
  'usage_daily',
  'visit',
] as const;

export type SeededOrg = Awaited<ReturnType<typeof seedOrg>>;

export async function seedOrg(db: Database, tag: string) {
  const inOneDay = new Date(Date.now() + 86_400_000);
  const [user] = await db
    .insert(schema.user)
    .values({ nome: `Pessoa ${tag}`, email: `${tag}@exemplo.test`, telefone: '11900000000' })
    .returning();
  const [org] = await db
    .insert(schema.organization)
    .values({
      // Fixo: o deslocamento do ponto publicado depende da organização.
      id: `org-teste-${tag}`,
      nome: `Org ${tag}`,
      slug: `org-${tag}`,
      statusConta: 'ativa',
      creciValidadoEm: new Date(),
    })
    .returning();
  const orgId = org!.id;
  const userId = user!.id;
  await db.insert(schema.membership).values({ orgId, userId, papel: 'owner' });
  await db.insert(schema.invitation).values({
    orgId,
    email: `convite-${tag}@exemplo.test`,
    expiraEm: inOneDay,
    convidadoPor: userId,
  });
  const [listing] = await db
    .insert(schema.listing)
    .values({
      orgId,
      responsavelId: userId,
      codigo: 'A1',
      status: 'publicado',
      publicadoEm: new Date(),
    })
    .returning();
  const ids = { orgId, listingId: listing!.id };
  await db.insert(schema.listingPhoto).values({ ...ids, r2Key: `fotos/${tag}`, status: 'pronta' });
  const [poi] = await db
    .insert(schema.poi)
    .values({
      categoria: 'parque',
      nome: 'Parque',
      geom: { lon: -46.53, lat: -23.66 },
      fonte: 'teste',
      versao: '1',
    })
    .returning();
  await db
    .insert(schema.listingNearby)
    .values({ ...ids, categoria: 'parque', poiId: poi!.id, distanciaM: 321, versaoPoi: '1' });
  const [lead] = await db
    .insert(schema.lead)
    .values({ ...ids, origem: 'localizacao', nome: 'Visitante', telefone: '11900000001' })
    .returning();
  const leadId = lead!.id;
  await db.insert(schema.leadEvent).values({ orgId, leadId, tipo: 'criacao' });
  await db.insert(schema.locationUnlock).values({ ...ids, leadId, sessaoHash: `sessao-${tag}` });
  await db.insert(schema.visit).values({ ...ids, leadId, data: '2026-12-10', periodo: 'tarde' });
  await db.insert(schema.report).values({ ...ids, motivo: 'indisponivel' });
  await db
    .insert(schema.domain)
    .values({ orgId, host: `${tag}.exemplo.test`, tipo: 'proprio', statusSsl: 'ativo' });
  const [job] = await db.insert(schema.importJob).values({ orgId, origem: 'csv' }).returning();
  await db.insert(schema.importItem).values({ orgId, jobId: job!.id, status: 'importado' });
  await db.insert(schema.feedExport).values({ orgId, token: `feed-${tag}` });
  await db.insert(schema.exportJob).values({ orgId, tipo: 'completa' });
  await db.insert(schema.aiJob).values({ ...ids, tipo: 'texto', modelo: 'teste' });
  const [subscription] = await db
    .insert(schema.subscription)
    .values({ orgId, plano: 'corretor', valor: 149 })
    .returning();
  await db
    .insert(schema.invoice)
    .values({ orgId, subscriptionId: subscription!.id, valor: 149, vencimento: '2026-12-10' });
  await db.insert(schema.auditLog).values({ orgId, acao: 'teste.semente' });
  await db.insert(schema.notification).values({ orgId, userId, canal: 'email', tipo: 'teste' });
  await db.insert(schema.privacyRequest).values({ orgId, contatoHash: `h-${tag}`, tipo: 'acesso' });
  await db.insert(schema.creciReview).values({ orgId, decisao: 'aprovado' });
  await db.insert(schema.consent).values({
    orgId,
    titularTipo: 'lead',
    titularId: leadId,
    finalidade: 'contato',
    textoVersao: '1',
  });
  // Consentimento de suporte já revogado: o acesso começa fechado.
  await db
    .insert(schema.supportGrant)
    .values({ orgId, concedidoPor: userId, expiraEm: inOneDay, revogadoEm: sql`now()` });
  await db
    .insert(schema.usageDaily)
    .values({ ...ids, dia: '2026-12-02', evento: 'listing_open', total: 1 });
  await db.insert(schema.featureFlag).values({ orgId, chave: 'importacao', valor: true });
  await db.insert(schema.pushSubscription).values({
    userId,
    endpoint: `https://push.exemplo.test/${tag}`,
    chaves: { p256dh: 'x', auth: 'y' },
  });
  return { orgId, userId, listingId: listing!.id, leadId, slug: org!.slug, tag };
}
