// Ciclo de vida (E10-06) com tempo simulado, sobre um banco temporário e o login do papel de
// jobs (o RLS vale). A fila e o R2 são falsos: guardam o que receberam.
import * as schema from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { queueMessage } from '@imobiliary/shared/contracts';
import { diasAntes } from '@imobiliary/shared/lifecycle';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ACOES, executarCiclo, type Saidas } from '../src/listings/ciclo';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 });

const T0 = new Date('2027-03-01T11:00:00Z');
/** `dias` depois de T0. */
const dia = (dias: number) => diasAntes(T0, -dias);

let database: TestDatabase;
let jobs: Awaited<ReturnType<typeof connectAs>>;

beforeAll(async () => {
  database = await createTestDatabase();
  jobs = await connectAs(database.url, 'jobs');
});
afterAll(async () => {
  await jobs?.close();
  await database?.drop();
});
beforeEach(async () => {
  // Cada teste começa sem organizações com imóveis (lead e visita impedem apagar o imóvel).
  await database.db.execute(sql`TRUNCATE listing, audit_log CASCADE`);
  await database.db.delete(schema.organization);
});

interface Publicado {
  evento: string;
  id: string;
  dados: Record<string, unknown>;
}

/** Fila e R2 falsos. Todo envio passa pelo contrato, como no Worker. */
function saidasFalsas() {
  const publicados: Publicado[] = [];
  const apagados: string[] = [];
  const falhas = new Set<string>();
  const saidas: Saidas = {
    publicar(evento, envios) {
      if (envios.length && falhas.has(evento)) return Promise.reject(new Error('fila fora'));
      for (const { id, dados } of envios) {
        queueMessage(evento, dados as never, { id, ocorridoEm: T0.toISOString() });
        publicados.push({ evento, id, dados });
      }
      return Promise.resolve();
    },
    apagarArquivos(chaves) {
      if (falhas.has('r2')) return Promise.reject(new Error('R2 fora'));
      apagados.push(...chaves);
      return Promise.resolve();
    },
  };
  const avisos = () =>
    publicados
      .filter((p) => p.evento === 'notify.send')
      .map(
        (p) => p.dados as { destinatario: object; aviso: { modelo: string; listingId: string } },
      );
  const mudancas = () =>
    publicados.filter((p) => p.evento === 'listing.changed').map((p) => p.dados.listingId);
  const limpar = () => {
    publicados.length = 0;
    apagados.length = 0;
  };
  return { saidas, publicados, apagados, falhas, avisos, mudancas, limpar };
}

const rodar = (fila: ReturnType<typeof saidasFalsas>, agora: Date) =>
  executarCiclo({ db: jobs.db, saidas: fila.saidas, agora });

async function organizacao(tag: string, statusConta: 'ativa' | 'cancelada' = 'ativa') {
  const orgId = `org-ciclo-${tag}`;
  const [pessoa] = await database.db
    .insert(schema.user)
    .values({ nome: `Pessoa ${tag}`, email: `ciclo-${tag}-${crypto.randomUUID()}@exemplo.test` })
    .returning();
  const userId = pessoa!.id;
  await database.db
    .insert(schema.organization)
    .values({ id: orgId, nome: `Org ${tag}`, slug: orgId, statusConta });
  await database.db.insert(schema.membership).values({ orgId, userId, papel: 'owner' });
  return { orgId, userId };
}
type Org = Awaited<ReturnType<typeof organizacao>>;

async function imovel(
  { orgId, userId }: Org,
  id: string,
  valores: Partial<typeof schema.listing.$inferInsert> = {},
) {
  await database.db.insert(schema.listing).values({
    id,
    orgId,
    responsavelId: userId,
    codigo: id.toUpperCase().replace(/[^A-Z0-9]/g, ''),
    status: 'publicado',
    finalidade: 'venda',
    publicadoEm: T0,
    confirmadoEm: T0,
    atualizadoEm: T0,
    ...valores,
  });
  return id;
}

const ler = async (id: string) =>
  (await database.db.select().from(schema.listing).where(eq(schema.listing.id, id)))[0];

describe('anúncio sem notícia', () => {
  it('60 dias pede confirmação, 90 pausa, sem repetir nem zerar a contagem', async () => {
    const org = await organizacao('prazo');
    await imovel(org, 'parado');
    await imovel(org, 'reservado', { status: 'reservado' });
    await imovel(org, 'rascunho', { status: 'rascunho', publicadoEm: null, confirmadoEm: null });
    await imovel(org, 'pausado', { status: 'pausado' });
    await imovel(org, 'excluido', { excluidoEm: dia(80) });
    const fila = saidasFalsas();

    await rodar(fila, dia(59));
    expect(fila.publicados).toEqual([]);

    expect(await rodar(fila, dia(60))).toMatchObject({ alertados: 2, pausados: 0 });
    const destinatario = { tipo: 'usuario', ...org };
    expect(fila.avisos()).toEqual(
      expect.arrayContaining([
        { destinatario, aviso: { modelo: 'confirmar_disponibilidade', listingId: 'parado' } },
        { destinatario, aviso: { modelo: 'confirmar_disponibilidade', listingId: 'reservado' } },
      ]),
    );
    expect(fila.avisos()).toHaveLength(2);
    expect(await ler('parado')).toMatchObject({
      status: 'publicado',
      alertaDisponibilidadeEm: dia(60),
      atualizadoEm: T0,
    });

    // O mesmo disparo de novo e os dias seguintes não repetem o aviso.
    fila.limpar();
    for (const quando of [dia(60), dia(61), dia(89)]) await rodar(fila, quando);
    expect(fila.publicados).toEqual([]);

    expect(await rodar(fila, dia(90))).toMatchObject({ alertados: 0, pausados: 2 });
    expect(await ler('parado')).toMatchObject({ status: 'pausado', atualizadoEm: T0 });
    expect(await ler('reservado')).toMatchObject({ status: 'pausado' });
    expect(fila.mudancas().sort()).toEqual(['parado', 'reservado']);
    expect(fila.avisos().map((a) => a.aviso.modelo)).toEqual([
      'anuncio_pausado',
      'anuncio_pausado',
    ]);

    fila.limpar();
    await rodar(fila, dia(90));
    await rodar(fila, dia(91));
    expect(fila.publicados).toEqual([]);
    expect((await ler('rascunho'))?.status).toBe('rascunho');
  });

  it('alteração ou confirmação reinicia a contagem e abre um novo alerta', async () => {
    const org = await organizacao('reinicio');
    await imovel(org, 'editado');
    await imovel(org, 'confirmado');
    const fila = saidasFalsas();
    await rodar(fila, dia(60));
    expect(fila.avisos()).toHaveLength(2);
    await database.db
      .update(schema.listing)
      .set({ atualizadoEm: dia(70) })
      .where(eq(schema.listing.id, 'editado'));
    await database.db
      .update(schema.listing)
      .set({ confirmadoEm: dia(80), atualizadoEm: sql`atualizado_em` })
      .where(eq(schema.listing.id, 'confirmado'));

    fila.limpar();
    await rodar(fila, dia(120));
    expect(fila.publicados).toEqual([]);

    await rodar(fila, dia(130));
    expect(fila.avisos().map((a) => a.aviso.listingId)).toEqual(['editado']);
    expect((await ler('editado'))?.status).toBe('publicado');
  });

  it('falha na fila não perde aviso, e a repetição usa o mesmo id', async () => {
    const org = await organizacao('falha');
    await imovel(org, 'alerta', { atualizadoEm: dia(20), confirmadoEm: dia(20) });
    await imovel(org, 'pausa');
    const fila = saidasFalsas();
    fila.falhas.add('notify.send');

    await expect(rodar(fila, dia(90))).rejects.toThrow('fila fora');
    expect((await ler('pausa'))?.status).toBe('pausado');
    expect(fila.mudancas()).toEqual(['pausa']);
    const [mudanca] = fila.publicados;

    fila.falhas.clear();
    fila.limpar();
    await rodar(fila, dia(90));
    expect(fila.publicados[0]).toEqual(mudanca);
    expect(fila.avisos().map((a) => [a.aviso.modelo, a.aviso.listingId])).toEqual([
      ['anuncio_pausado', 'pausa'],
      ['confirmar_disponibilidade', 'alerta'],
    ]);

    fila.limpar();
    await rodar(fila, dia(91));
    expect(fila.publicados).toEqual([]);
  });

  it('responsável fora da equipe: avisa os gestores; conta cancelada não recebe', async () => {
    const org = await organizacao('saiu');
    await imovel(org, 'orfao');
    await database.db
      .update(schema.membership)
      .set({ ativo: false })
      .where(eq(schema.membership.orgId, org.orgId));
    const cancelada = await organizacao('cancelada', 'cancelada');
    await imovel(cancelada, 'cancelado-60', { atualizadoEm: dia(0) });
    await imovel(cancelada, 'cancelado-90', {
      atualizadoEm: dia(-30),
      publicadoEm: dia(-30),
      confirmadoEm: null,
    });
    const fila = saidasFalsas();

    await rodar(fila, dia(60));
    expect(fila.avisos()).toEqual([
      {
        destinatario: { tipo: 'gestores', orgId: org.orgId },
        aviso: { modelo: 'confirmar_disponibilidade', listingId: 'orfao' },
      },
    ]);
    expect((await ler('cancelado-90'))?.status).toBe('pausado');
  });
});

describe('vendido e alugado', () => {
  it('saem da vitrine aos 30 dias, avisando a mudança uma vez por venda', async () => {
    const org = await organizacao('vendido');
    const base = { vendidoEm: T0, atualizadoEm: T0 };
    await imovel(org, 'vendido', { ...base, status: 'vendido' });
    await imovel(org, 'alugado', { ...base, status: 'alugado', finalidade: 'locacao' });
    const fila = saidasFalsas();

    await rodar(fila, dia(29));
    expect(fila.publicados).toEqual([]);
    expect(await rodar(fila, dia(30))).toMatchObject({ sairamDaVitrine: 2, pausados: 0 });
    expect(fila.mudancas().sort()).toEqual(['alugado', 'vendido']);
    fila.limpar();
    // Muito depois: continua vendido, nunca é pausado nem apagado.
    await rodar(fila, dia(200));
    expect(fila.publicados).toEqual([]);
    expect((await ler('vendido'))?.status).toBe('vendido');

    // Voltou ao ar e foi vendido de novo: sai outra vez.
    await database.db
      .update(schema.listing)
      .set({ vendidoEm: dia(210), atualizadoEm: dia(210) })
      .where(eq(schema.listing.id, 'vendido'));
    await rodar(fila, dia(240));
    expect(fila.mudancas()).toEqual(['vendido']);
  });
});

describe('lixeira', () => {
  const excluido = { status: 'pausado' as const, excluidoEm: T0 };

  async function comFotos(org: Org, id: string) {
    await imovel(org, id, excluido);
    await database.db.insert(schema.listingPhoto).values(
      [1, 2].map((n) => ({
        orgId: org.orgId,
        listingId: id,
        r2Key: `${org.orgId}/${id}/${n}`,
        ordem: n,
      })),
    );
  }

  it('apaga só depois de 30 dias, com as fotos', async () => {
    const org = await organizacao('lixo');
    await comFotos(org, 'velho');
    await database.db.insert(schema.usageDaily).values({
      orgId: org.orgId,
      listingId: 'velho',
      dia: '2027-03-01',
      evento: 'listing_open',
      total: 1,
    });
    await database.db
      .insert(schema.report)
      .values({ orgId: org.orgId, listingId: 'velho', motivo: 'indisponivel' });
    const fila = saidasFalsas();

    await rodar(fila, new Date(dia(30).getTime() - 1));
    expect(await ler('velho')).toBeDefined();
    expect(fila.apagados).toEqual([]);

    expect(await rodar(fila, dia(30))).toMatchObject({ apagados: 1 });
    expect(await ler('velho')).toBeUndefined();
    expect(fila.apagados.sort()).toEqual([`${org.orgId}/velho/1`, `${org.orgId}/velho/2`]);
    expect(fila.mudancas()).toEqual(['velho']);
    const registros = await database.db
      .select()
      .from(schema.auditLog)
      .where(and(eq(schema.auditLog.alvo, 'velho'), eq(schema.auditLog.acao, ACOES.apagado)));
    expect(registros).toHaveLength(1);
  });

  it('imóvel com lead, visita ou desbloqueio fica', async () => {
    const org = await organizacao('contato');
    const ids = ['com-lead', 'com-visita', 'com-desbloqueio'];
    for (const id of ids) await imovel(org, id, excluido);
    const [contato] = await database.db
      .insert(schema.lead)
      .values({ orgId: org.orgId, listingId: 'com-lead', origem: 'visita' })
      .returning();
    const leadId = contato!.id;
    await database.db.insert(schema.visit).values({
      orgId: org.orgId,
      leadId,
      listingId: 'com-visita',
      data: '2027-03-10',
      periodo: 'manha',
    });
    await database.db.insert(schema.locationUnlock).values({
      orgId: org.orgId,
      leadId,
      listingId: 'com-desbloqueio',
      sessaoHash: 'a'.repeat(64),
    });
    const fila = saidasFalsas();

    expect(await rodar(fila, dia(400))).toMatchObject({ apagados: 0 });
    for (const id of ids) expect(await ler(id)).toBeDefined();
  });

  it('R2 fora: nada é apagado do banco, e a próxima execução conclui', async () => {
    const org = await organizacao('r2');
    await comFotos(org, 'preso');
    const fila = saidasFalsas();
    fila.falhas.add('r2');
    await expect(rodar(fila, dia(31))).rejects.toThrow('R2 fora');
    expect(await ler('preso')).toBeDefined();

    fila.falhas.clear();
    await rodar(fila, dia(32));
    expect(await ler('preso')).toBeUndefined();
    expect(fila.apagados).toHaveLength(2);
  });
});

it('a falha numa organização não segura as outras', async () => {
  const primeira = await organizacao('a');
  const segunda = await organizacao('b');
  await imovel(primeira, 'da-a');
  await imovel(segunda, 'da-b');
  const fila = saidasFalsas();
  let chamadas = 0;
  const saidas: Saidas = {
    ...fila.saidas,
    publicar: (evento, envios) =>
      ++chamadas === 1
        ? Promise.reject(new Error('só a primeira'))
        : fila.saidas.publicar(evento, envios),
  };
  await expect(executarCiclo({ db: jobs.db, saidas, agora: dia(90) })).rejects.toThrow(
    'só a primeira',
  );
  expect(fila.avisos().map((a) => a.aviso.listingId)).toEqual(['da-b']);
});
