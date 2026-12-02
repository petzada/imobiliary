// Pedidos e uso da IA num banco temporário, com o login do papel da aplicação (RLS) e fila falsa.
import * as schema from '@imobiliary/db';
import { withOrg } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { QueueMessage, SERVER_FUNCTIONS } from '@imobiliary/shared/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { analisarFotos, consultarUso, type ContextoDeIa, gerarTexto } from './trabalhos';

// Banco no Neon: folga para máquina carregada.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 });

let database: TestDatabase;
let app: Awaited<ReturnType<typeof connectAs>> | undefined;

beforeAll(async () => {
  database = await createTestDatabase();
  app = await connectAs(database.url, 'app', { max: 6 });
});
afterAll(async () => {
  await app?.close();
  await database?.drop();
});

async function organizacao(tag: string) {
  const orgId = `org-web-${tag}`;
  const [user] = await database.db
    .insert(schema.user)
    .values({ nome: tag, email: `web-${tag}@exemplo.test` })
    .returning();
  const userId = user!.id;
  await database.db.insert(schema.organization).values({ id: orgId, nome: tag, slug: orgId });
  await database.db.insert(schema.membership).values({ orgId, userId, papel: 'owner' });
  const [imovel] = await database.db
    .insert(schema.listing)
    .values({ orgId, responsavelId: userId, codigo: 'W1' })
    .returning();
  const contexto: ContextoDeIa = {
    orgId,
    userId,
    statusConta: 'ativa',
    noBanco: (run) => withOrg(app!.db, { orgId, userId }, run),
  };
  return { orgId, userId, listingId: imovel!.id, contexto };
}

type Organizacao = Awaited<ReturnType<typeof organizacao>>;

const trabalhos = (
  { orgId, userId, listingId }: Organizacao,
  quantos: number,
  valores: Partial<typeof schema.aiJob.$inferInsert> = {},
) =>
  database.db.insert(schema.aiJob).values(
    Array.from({ length: quantos }, () => ({
      orgId,
      userId,
      listingId,
      tipo: 'texto' as const,
      modelo: 'claude-haiku-5-5',
      status: 'concluido' as const,
      ...valores,
    })),
  );

const doImovel = (listingId: string) =>
  database.db.select().from(schema.aiJob).where(eq(schema.aiJob.listingId, listingId));

const fila = () => vi.fn((mensagem: unknown) => Promise.resolve(mensagem));
const pedido = (listingId: string) => ({ listingId, tom: 'direto' as const });

describe('pedir texto e fotos', () => {
  it('grava o trabalho pendente e publica só os identificadores', async () => {
    const org = await organizacao('pede');
    const publicar = fila();
    const trabalho = await gerarTexto(org.contexto, pedido(org.listingId), publicar);

    expect(SERVER_FUNCTIONS['ai.generateText'].output.parse(trabalho)).toMatchObject({
      status: 'pendente',
      resultado: null,
    });
    const mensagem = QueueMessage.parse(publicar.mock.calls[0]?.[0]);
    expect(mensagem).toMatchObject({
      tipo: 'ai.text',
      dados: { orgId: org.orgId, listingId: org.listingId, jobId: trabalho.jobId },
    });
    expect((await doImovel(org.listingId))[0]).toMatchObject({
      userId: org.userId,
      resultado: { tom: 'direto' },
      custoEstimado: 0,
    });

    await analisarFotos(org.contexto, { listingId: org.listingId }, publicar);
    expect(QueueMessage.parse(publicar.mock.calls[1]?.[0]).tipo).toBe('ai.photos');
  });

  it('cliques simultâneos criam um trabalho e publicam uma vez', async () => {
    const org = await organizacao('duplo');
    const publicar = fila();
    const [a, b] = await Promise.all([
      gerarTexto(org.contexto, pedido(org.listingId), publicar),
      gerarTexto(org.contexto, pedido(org.listingId), publicar),
    ]);
    expect(a.jobId).toBe(b.jobId);
    expect(publicar).toHaveBeenCalledTimes(1);
    expect(await doImovel(org.listingId)).toHaveLength(1);
  });

  it('não alcança imóvel de outra organização nem conta suspensa', async () => {
    const [a, b] = [await organizacao('dona'), await organizacao('outra')];
    const publicar = fila();
    await expect(gerarTexto(b.contexto, pedido(a.listingId), publicar)).rejects.toMatchObject({
      body: { code: 'nao_encontrado' },
    });
    const suspensa = { ...a.contexto, statusConta: 'suspensa' as const };
    await expect(gerarTexto(suspensa, pedido(a.listingId), publicar)).rejects.toMatchObject({
      body: { code: 'conta_inativa' },
    });
    expect(publicar).not.toHaveBeenCalled();
  });

  it('fila fora do ar: o trabalho fica em erro e não gasta o limite', async () => {
    const org = await organizacao('semfila');
    const publicar = () => Promise.reject(new Error('fora'));
    await expect(gerarTexto(org.contexto, pedido(org.listingId), publicar)).rejects.toMatchObject({
      body: { code: 'servico_indisponivel' },
    });
    const uso = await consultarUso(org.contexto, { listingId: org.listingId });
    expect(uso.textos.usados).toBe(0);
    expect(uso.trabalhos[0]).toMatchObject({ status: 'erro' });
  });
});

describe('limites do mês (D27)', () => {
  it('100 textos por assento: dois pedidos no 99º, só um passa', async () => {
    const org = await organizacao('textos');
    await trabalhos(org, 99);
    await trabalhos(org, 5, { status: 'erro' });
    await trabalhos(org, 5, { criadoEm: new Date(Date.now() - 40 * 86_400_000) });
    const [outro] = await database.db
      .insert(schema.listing)
      .values({ orgId: org.orgId, responsavelId: org.userId, codigo: 'W2' })
      .returning();

    const pedidos = await Promise.allSettled([
      gerarTexto(org.contexto, pedido(org.listingId), fila()),
      gerarTexto(org.contexto, pedido(outro!.id), fila()),
    ]);
    const recusados = pedidos.flatMap((p) =>
      p.status === 'rejected' ? [p.reason as unknown] : [],
    );
    expect(recusados).toHaveLength(1);
    expect(recusados[0]).toMatchObject({
      body: {
        code: 'limite_ia',
        message: 'Você usou as 100 gerações de texto deste mês. Elas voltam no dia 1º',
      },
    });
    // Outro assento da mesma organização tem os seus 100; fotos não têm limite de quantidade.
    const [colega] = await database.db
      .insert(schema.user)
      .values({ nome: 'colega', email: 'web-colega@exemplo.test' })
      .returning();
    await database.db
      .insert(schema.membership)
      .values({ orgId: org.orgId, userId: colega!.id, papel: 'corretor' });
    const contexto = { ...org.contexto, userId: colega!.id };
    expect((await consultarUso(contexto, {})).textos).toEqual({ usados: 0, limite: 100 });
    await analisarFotos(org.contexto, { listingId: org.listingId }, fila());
  });

  it('teto de US$ 3: recusa texto e fotos com a mensagem da conta', async () => {
    const org = await organizacao('teto');
    await trabalhos(org, 1, { custoEstimado: 3 });
    const publicar = fila();
    for (const tentar of [
      () => gerarTexto(org.contexto, pedido(org.listingId), publicar),
      () => analisarFotos(org.contexto, { listingId: org.listingId }, publicar),
    ]) {
      await expect(tentar()).rejects.toMatchObject({
        body: {
          code: 'limite_ia',
          message: 'O limite de IA da conta acabou neste mês. Ele volta no dia 1º',
        },
      });
    }
    expect(publicar).not.toHaveBeenCalled();
  });

  it('uso: custo em centavos, alerta a 80% e os trabalhos do imóvel', async () => {
    const org = await organizacao('uso');
    await trabalhos(org, 1, { custoEstimado: 2.400001 });
    const uso = await consultarUso(org.contexto, { listingId: org.listingId });

    expect(SERVER_FUNCTIONS['ai.usage'].output.parse(uso)).toMatchObject({
      textos: { usados: 1, limite: 100 },
      custoUsd: { usado: 2.41, teto: 3 },
      alerta: true,
    });
    expect(uso.trabalhos).toHaveLength(1);
    expect((await consultarUso(org.contexto, {})).trabalhos).toEqual([]);
  });
});
