// Organizações, imóveis e trabalhos de IA fictícios, gravados pelo dono do banco temporário.
import * as schema from '@imobiliary/db';
import type { Database } from '@imobiliary/db';
import { eq } from 'drizzle-orm';

/** Dados que nunca podem chegar à IA: contato de lead, endereço exato e texto livre digitado. */
export const PESSOAIS = {
  lead: { nome: 'Maria Visitante', telefone: '11977776666', email: 'maria@exemplo.test' },
  rua: 'Rua das Acácias',
  numero: '4321',
  complemento: 'apto 87',
  cep: '09015020',
  lat: -23.65432,
  titulo: 'Falar com João',
  descricao: 'Ligue 11 98888-7777',
  caracteristica: 'chaves com Dona Cida',
};

export async function criarOrganizacao(db: Database, tag: string) {
  const orgId = `org-ia-${tag}`;
  const [user] = await db
    .insert(schema.user)
    .values({ nome: `Pessoa ${tag}`, email: `ia-${tag}@exemplo.test` })
    .returning();
  const userId = user!.id;
  await db
    .insert(schema.organization)
    .values({ id: orgId, nome: `Org ${tag}`, slug: orgId, statusConta: 'ativa' });
  await db.insert(schema.membership).values({ orgId, userId, papel: 'owner' });
  const [listing] = await db
    .insert(schema.listing)
    .values({
      orgId,
      responsavelId: userId,
      codigo: 'IA1',
      finalidade: 'venda',
      tipo: 'apartamento',
      preco: 450000,
      quartos: 2,
      caracteristicas: ['piscina', PESSOAIS.caracteristica],
      bairro: 'Jardim',
      cidade: 'Santo André',
      rua: PESSOAIS.rua,
      numero: PESSOAIS.numero,
      complemento: PESSOAIS.complemento,
      cep: PESSOAIS.cep,
      geom: { lon: -46.53, lat: PESSOAIS.lat },
      titulo: PESSOAIS.titulo,
      descricao: PESSOAIS.descricao,
    })
    .returning();
  const listingId = listing!.id;
  await db.insert(schema.lead).values({ orgId, listingId, origem: 'whatsapp', ...PESSOAIS.lead });
  return { orgId, userId, listingId };
}

export type Organizacao = Awaited<ReturnType<typeof criarOrganizacao>>;

export async function criarTrabalho(
  db: Database,
  { orgId, userId, listingId }: Organizacao,
  valores: Partial<typeof schema.aiJob.$inferInsert> = {},
) {
  const [job] = await db
    .insert(schema.aiJob)
    .values({ orgId, userId, listingId, tipo: 'texto', modelo: 'claude-haiku-5-5', ...valores })
    .returning();
  return { orgId, listingId, jobId: job!.id };
}

export async function lerTrabalho(db: Database, jobId: string) {
  const [job] = await db.select().from(schema.aiJob).where(eq(schema.aiJob.id, jobId));
  return job!;
}
