// Confirmação de disponibilidade (E10-06) pelo painel e pelo link de um clique, e os prazos da
// lixeira, sobre um banco temporário com o login do papel `app`: o RLS vale.
import * as schema from '@imobiliary/db';
import { withOrg } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { assinarDisponibilidade, diasAntes } from '@imobiliary/shared/lifecycle';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  listarImoveis,
  moverParaLixeira,
  mudarStatus,
  restaurar,
} from '../src/server/listings/carteira';
import { detalhar } from '../src/server/listings/detalhe';
import { confirmarDisponibilidade, usarLink } from '../src/server/listings/disponibilidade';
import type { ContextoMembro } from '../src/server/org/acesso';
import type { Papel } from '../src/server/org/papeis';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 });

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras';
const AGORA = new Date();
const haDias = (dias: number) => diasAntes(AGORA, dias);
const ORG = 'org-disp';
const OUTRA = 'org-disp-outra';

let database: TestDatabase;
let app: Awaited<ReturnType<typeof connectAs>>;
const pessoas = {} as Record<'dona' | 'corretor' | 'colega' | 'vizinha', string>;

function contexto(userId: string, papel: Papel, orgId = ORG) {
  return {
    orgId,
    userId,
    papel,
    noBanco: (run) => withOrg(app.db, { orgId, userId }, run),
  } as ContextoMembro;
}
const dona = () => contexto(pessoas.dona, 'owner');

const ler = async (id: string) =>
  (await database.db.select().from(schema.listing).where(eq(schema.listing.id, id)))[0]!;

/** Anúncio parado há 70 dias, já avisado há 10, de responsabilidade do corretor. */
async function parado(
  id: string,
  valores: Partial<typeof schema.listing.$inferInsert> = {},
): Promise<string> {
  await database.db.insert(schema.listing).values({
    id,
    orgId: ORG,
    responsavelId: pessoas.corretor,
    codigo: id.toUpperCase().replace(/[^A-Z0-9]/g, ''),
    status: 'publicado',
    finalidade: 'venda',
    titulo: `Imóvel ${id}`,
    publicadoEm: haDias(70),
    confirmadoEm: haDias(70),
    alertaDisponibilidadeEm: haDias(10),
    atualizadoEm: haDias(70),
    ...valores,
  });
  return id;
}

const link = (listingId: string, userId = pessoas.corretor, emitidoEm = haDias(10), orgId = ORG) =>
  assinarDisponibilidade(SEGREDO, { orgId, listingId, userId }, emitidoEm);
const abrir = (token: string) => usarLink(app.db, SEGREDO, token);
const confirmar = (token: string) => usarLink(app.db, SEGREDO, token, { confirmar: true });

beforeAll(async () => {
  database = await createTestDatabase();
  app = await connectAs(database.url, 'app');
  const nomes = ['dona', 'corretor', 'colega', 'vizinha'] as const;
  for (const nome of nomes) {
    const [pessoa] = await database.db
      .insert(schema.user)
      .values({ nome, email: `${nome}@exemplo.test` })
      .returning();
    pessoas[nome] = pessoa!.id;
  }
  await database.db.insert(schema.organization).values([
    { id: ORG, nome: 'Org', slug: ORG, statusConta: 'ativa' },
    { id: OUTRA, nome: 'Outra', slug: OUTRA, statusConta: 'ativa' },
  ]);
  await database.db.insert(schema.membership).values([
    { orgId: ORG, userId: pessoas.dona, papel: 'owner' },
    { orgId: ORG, userId: pessoas.corretor, papel: 'corretor' },
    { orgId: ORG, userId: pessoas.colega, papel: 'corretor' },
    { orgId: OUTRA, userId: pessoas.vizinha, papel: 'owner' },
  ]);
});
afterAll(async () => {
  await app?.close();
  await database?.drop();
});
beforeEach(async () => {
  await database.db.delete(schema.listing);
  await database.db.update(schema.membership).set({ ativo: true });
});

describe('link de um clique', () => {
  it('abrir não grava; confirmar grava uma vez só', async () => {
    const token = await link(await parado('um'));
    for (let i = 0; i < 3; i++) {
      expect(await abrir(token)).toEqual({
        situacao: 'pendente',
        imovel: { codigo: 'UM', titulo: 'Imóvel um' },
      });
    }
    expect((await ler('um')).confirmadoEm).toEqual(haDias(70));

    expect(await confirmar(token)).toMatchObject({
      situacao: 'confirmado',
      mudou: { orgId: ORG, listingId: 'um' },
    });
    const depois = await ler('um');
    expect(depois.confirmadoEm!.getTime()).toBeGreaterThanOrEqual(AGORA.getTime());
    expect(depois).toMatchObject({ status: 'publicado', alertaDisponibilidadeEm: null });

    const segunda = await confirmar(token);
    expect(segunda.situacao).toBe('confirmado');
    expect(segunda.mudou).toBeUndefined();
    expect((await ler('um')).confirmadoEm).toEqual(depois.confirmadoEm);
    expect((await abrir(token)).situacao).toBe('confirmado');
  });

  it('dois envios ao mesmo tempo gravam uma vez', async () => {
    const token = await link(await parado('duplo'));
    const respostas = await Promise.all([confirmar(token), confirmar(token)]);
    expect(respostas.map((r) => r.situacao)).toEqual(['confirmado', 'confirmado']);
    expect(respostas.filter((r) => r.mudou)).toHaveLength(1);
  });

  it('vence, e não aceita adulteração', async () => {
    await parado('velho');
    const vencido = await link('velho', pessoas.corretor, haDias(31));
    expect(await confirmar(vencido)).toEqual({ situacao: 'expirado' });
    expect(await confirmar(`${await link('velho')}x`)).toEqual({ situacao: 'invalido' });
    expect((await ler('velho')).confirmadoEm).toEqual(haDias(70));
  });

  it('vale para o responsável e o gestor, enquanto estiverem na equipe', async () => {
    await parado('equipe');
    expect((await abrir(await link('equipe', pessoas.dona))).situacao).toBe('pendente');
    // Colega corretor, pessoa de fora e organização trocada.
    for (const token of [
      await link('equipe', pessoas.colega),
      await link('equipe', pessoas.vizinha),
      await link('equipe', pessoas.vizinha, haDias(1), OUTRA),
    ]) {
      expect(await confirmar(token)).toEqual({ situacao: 'invalido' });
    }
    const doCorretor = await link('equipe');
    await database.db
      .update(schema.membership)
      .set({ ativo: false })
      .where(eq(schema.membership.userId, pessoas.corretor));
    expect(await confirmar(doCorretor)).toEqual({ situacao: 'invalido' });
    expect((await ler('equipe')).confirmadoEm).toEqual(haDias(70));
  });

  it('não reativa pausado nem mexe em vendido ou excluído', async () => {
    const casos = [
      ['pausado', { status: 'pausado' as const }, 'pausado'],
      ['vendido', { status: 'vendido' as const, vendidoEm: haDias(1) }, 'fora_do_ar'],
      ['excluido', { excluidoEm: haDias(1) }, 'fora_do_ar'],
    ] as const;
    for (const [id, valores, situacao] of casos) {
      await parado(id, valores);
      expect((await confirmar(await link(id))).situacao).toBe(situacao);
      expect((await ler(id)).confirmadoEm).toEqual(haDias(70));
    }
  });
});

describe('listings.confirmAvailable', () => {
  const pelaTela = (quem: ContextoMembro, listingId: string) =>
    confirmarDisponibilidade(quem, { listingId }, AGORA);

  it('confirma o anúncio no ar e gasta o link já emitido', async () => {
    await parado('tela', { status: 'reservado' });
    const token = await link('tela');
    expect(await pelaTela(contexto(pessoas.corretor, 'corretor'), 'tela')).toEqual({
      confirmadoEm: AGORA.toISOString(),
    });
    expect(await ler('tela')).toMatchObject({ confirmadoEm: AGORA, alertaDisponibilidadeEm: null });
    const depois = await confirmar(token);
    expect(depois.situacao).toBe('confirmado');
    expect(depois.mudou).toBeUndefined();
  });

  it('recusa o que não está no ar, imóvel alheio e de outra organização', async () => {
    await parado('fora', { status: 'pausado' });
    await parado('lixo', { excluidoEm: haDias(1) });
    await parado('alheio');
    for (const id of ['fora', 'lixo']) {
      await expect(pelaTela(dona(), id)).rejects.toMatchObject({ body: { code: 'conflito' } });
    }
    await expect(pelaTela(contexto(pessoas.colega, 'corretor'), 'alheio')).rejects.toMatchObject({
      body: { code: 'sem_permissao' },
    });
    await expect(
      pelaTela(contexto(pessoas.vizinha, 'owner', OUTRA), 'alheio'),
    ).rejects.toMatchObject({ body: { code: 'nao_encontrado' } });
  });
});

describe('status, lixeira e vitrine', () => {
  it('reservar ou reativar confirma', async () => {
    await parado('reserva');
    await mudarStatus(dona(), { listingIds: ['reserva'], status: 'reservado' }, AGORA);
    expect(await ler('reserva')).toMatchObject({
      confirmadoEm: AGORA,
      alertaDisponibilidadeEm: null,
    });
  });

  it('excluir e restaurar não reiniciam a contagem', async () => {
    await parado('vaivem');
    const ids = { listingIds: ['vaivem'] };
    await moverParaLixeira(dona(), ids, AGORA);
    await restaurar(dona(), ids, AGORA);
    expect(await ler('vaivem')).toMatchObject({ excluidoEm: null, atualizadoEm: haDias(70) });
  });

  it('depois de 30 dias não aparece na lixeira nem volta', async () => {
    await parado('dentro', { excluidoEm: haDias(29) });
    await parado('vencido', { excluidoEm: haDias(30) });
    const lixeira = await listarImoveis(dona(), { lixeira: true, pagina: 1, porPagina: 20 }, AGORA);
    expect(lixeira.itens.map((i) => i.id)).toEqual(['dentro']);
    expect(lixeira.total).toBe(1);
    await expect(
      restaurar(dona(), { listingIds: ['dentro', 'vencido'] }, AGORA),
    ).rejects.toMatchObject({ body: { code: 'conflito' } });
    expect((await ler('dentro')).excluidoEm).not.toBeNull();
    await restaurar(dona(), { listingIds: ['dentro'] }, AGORA);
  });

  it('vendido deixa de ter endereço público depois de 30 dias', async () => {
    await parado('recente', { status: 'vendido', vendidoEm: haDias(29) });
    await parado('antigo', { status: 'vendido', vendidoEm: haDias(31) });
    const url = (id: string) =>
      dona()
        .noBanco((tx) => detalhar(tx, dona(), id))
        .then((d) => d.urlPublica);
    expect(await url('recente')).toContain('RECENTE');
    expect(await url('antigo')).toBeNull();
  });
});
