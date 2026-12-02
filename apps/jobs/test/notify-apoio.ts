// Organização fictícia com corretores, imóvel, lead e visita, gravada pelo dono do banco
// temporário.
import * as schema from '@imobiliary/db';
import type { Database } from '@imobiliary/db';
import { eq } from 'drizzle-orm';

export const VISITANTE = { nome: 'Maria Visitante', email: 'maria.visitante@exemplo.test' };

export async function pessoa(
  db: Database,
  email: string,
  valores: Partial<typeof schema.user.$inferInsert> = {},
) {
  const [conta] = await db
    .insert(schema.user)
    .values({ nome: 'Pessoa', email, ...valores })
    .returning();
  return conta!.id;
}

export async function inscrever(db: Database, userId: string, nome: string) {
  await db.insert(schema.pushSubscription).values({
    userId,
    endpoint: `https://fcm.googleapis.com/fcm/send/${nome}`,
    chaves: { p256dh: 'p256dh-de-teste', auth: 'auth-de-teste' },
  });
}

/** Dono sem opt-in e corretor com opt-in, telefone e um aparelho. */
export async function criarImobiliaria(db: Database, tag: string) {
  const orgId = `org-avisos-${tag}`;
  const dono = await pessoa(db, `dono-${tag}@exemplo.test`);
  const corretor = await pessoa(db, `corretor-${tag}@exemplo.test`, {
    telefone: '(11) 98888-7777',
    avisoWhatsappOptin: true,
  });
  await db
    .insert(schema.organization)
    .values({ id: orgId, nome: `Imobiliária ${tag}`, slug: orgId, statusConta: 'ativa' });
  await db.insert(schema.membership).values([
    { orgId, userId: dono, papel: 'owner' },
    { orgId, userId: corretor, papel: 'corretor' },
  ]);
  await inscrever(db, corretor, tag);
  const [imovel] = await db
    .insert(schema.listing)
    .values({
      orgId,
      responsavelId: corretor,
      codigo: 'AV1',
      titulo: 'Casa na Vila Assunção',
      finalidade: 'venda',
      tipo: 'casa',
      preco: 450000,
    })
    .returning();
  const listingId = imovel!.id;
  const [contato] = await db
    .insert(schema.lead)
    .values({ orgId, listingId, origem: 'visita', atribuidoA: corretor, ...VISITANTE })
    .returning();
  const leadId = contato!.id;
  const [visita] = await db
    .insert(schema.visit)
    .values({
      orgId,
      listingId,
      leadId,
      data: '2026-12-05',
      periodo: 'manha',
      horario: '10:30',
      status: 'agendada',
      tokenConfirmacao: `token-${tag}`,
    })
    .returning();
  return { orgId, dono, corretor, listingId, leadId, visitId: visita!.id };
}

export type Imobiliaria = Awaited<ReturnType<typeof criarImobiliaria>>;

export const avisosDe = (db: Database, evento: string) =>
  db
    .select()
    .from(schema.notification)
    .then((linhas) =>
      linhas.filter((linha) => (linha.dados as { evento?: string } | null)?.evento === evento),
    );

export const aparelhosDe = (db: Database, userId: string) =>
  db.select().from(schema.pushSubscription).where(eq(schema.pushSubscription.userId, userId));
