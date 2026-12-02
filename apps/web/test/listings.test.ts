// Carteira do painel (E10-01) sobre um banco temporário, com o login do papel `app`: o RLS vale.
// Filtros, números de 30 dias, status em lote, cópia e lixeira, por papel.
import { lead, listing, listingPhoto, membership, organization, usageDaily } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import type { FnInput, FnOutput } from '@imobiliary/shared/contracts';
import { dayInSaoPaulo } from '@imobiliary/shared/format';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  listarImoveis,
  moverParaLixeira,
  mudarStatus,
  restaurar,
} from '../src/server/listings/carteira';
import { detalhar, duplicarImovel, novoCodigo } from '../src/server/listings/detalhe';
import { motivoDaRecusa } from '../src/server/listings/regras';
import { comoMembro } from '../src/server/org/acesso';
import { criarOrganizacao, trocarOrganizacao } from '../src/server/org/contas';
import { contaLogada, montarAuth } from './auth-apoio';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 });
vi.spyOn(console, 'info').mockImplementation(() => undefined);

const DIA = 86_400_000;
const AGORA = new Date();
const haDias = (dias: number) => new Date(AGORA.getTime() - dias * DIA);

let database: TestDatabase;
let loginAuth: Awaited<ReturnType<typeof connectAs>>;
let loginApp: Awaited<ReturnType<typeof connectAs>>;
let ambiente: ReturnType<typeof montarAuth>;
type Pessoa = Awaited<ReturnType<typeof contaLogada>>;
let gestora: Pessoa;
let corretor: Pessoa;
let vizinha: Pessoa;
let org: string;
let outraOrg: string;

const de = (pessoa: Pessoa) => ({
  auth: ambiente.auth,
  authDb: loginAuth.db,
  db: loginApp.db,
  headers: pessoa.nav.headers(),
});

const listar = (pessoa: Pessoa, data: FnInput<'listings.list'> = {}) =>
  comoMembro(de(pessoa), 'listings.list', data, (c, e) => listarImoveis(c, e, AGORA));
const status = (pessoa: Pessoa, data: FnInput<'listings.setStatus'>) =>
  comoMembro(de(pessoa), 'listings.setStatus', data, mudarStatus);
const excluir = (pessoa: Pessoa, listingIds: string[]) =>
  comoMembro(de(pessoa), 'listings.trash', { listingIds }, moverParaLixeira);
const voltar = (pessoa: Pessoa, listingIds: string[]) =>
  comoMembro(de(pessoa), 'listings.restore', { listingIds }, restaurar);
const duplicar = (pessoa: Pessoa, listingId: string) =>
  comoMembro(de(pessoa), 'listings.duplicate', { listingId }, duplicarImovel);
const obter = (pessoa: Pessoa, listingId: string) =>
  comoMembro(de(pessoa), 'listings.get', { listingId }, ({ noBanco, ...quem }) =>
    noBanco((tx) => detalhar(tx, quem, listingId)),
  );

const codigos = (saida: FnOutput<'listings.list'>) => saida.itens.map((i) => i.codigo).sort();
const falha = (code: string) => ({ body: { code } });
const noBanco = async (id: string) =>
  (await database.db.select().from(listing).where(eq(listing.id, id)))[0]!;

const ponto = { lat: -23.66, lon: -46.53 };

beforeAll(async () => {
  database = await createTestDatabase();
  [loginAuth, loginApp] = await Promise.all([
    connectAs(database.url, 'auth'),
    connectAs(database.url, 'app'),
  ]);
  ambiente = montarAuth(loginAuth.db);
  gestora = await contaLogada(ambiente, 'gestora@exemplo.test', 'Gestora Teste');
  corretor = await contaLogada(ambiente, 'corretor@exemplo.test', 'Corretor Teste');
  vizinha = await contaLogada(ambiente, 'vizinha@exemplo.test', 'Vizinha Teste');
  const creci = { creciNumero: '12345', creciUf: 'SP' as const };
  ({ orgId: org } = await criarOrganizacao(de(gestora), {
    tipo: 'imobiliaria',
    nome: 'Imobiliária Teste',
    ...creci,
  }));
  ({ orgId: outraOrg } = await criarOrganizacao(de(vizinha), {
    tipo: 'autonomo',
    nome: 'Vizinha Teste',
    ...creci,
  }));
  await database.db
    .insert(membership)
    .values({ orgId: org, userId: corretor.userId, papel: 'corretor' });
  // O corretor entrou antes do vínculo: a sessão dele ainda não tem organização.
  await trocarOrganizacao(de(corretor), { orgId: org });

  const base = { orgId: org, responsavelId: gestora.userId, geom: ponto };
  const publicado = { status: 'publicado' as const, publicadoEm: haDias(40) };
  await database.db.insert(listing).values([
    {
      ...base,
      ...publicado,
      id: 'venda-sa',
      codigo: 'VENDA1',
      finalidade: 'venda',
      titulo: 'Apartamento no Jardim',
      preco: 650000,
      bairro: 'Jardim',
      cidade: 'Santo André',
      atualizadoEm: haDias(1),
    },
    {
      ...base,
      ...publicado,
      id: 'locacao-sbc',
      codigo: 'LOCA1',
      finalidade: 'locacao',
      titulo: 'Casa para alugar',
      preco: 3200,
      cidade: 'São Bernardo do Campo',
      atualizadoEm: haDias(2),
    },
    {
      ...base,
      id: 'rascunho-sem-ponto',
      codigo: 'RASC1',
      geom: null,
      cidade: 'Santo André',
      atualizadoEm: haDias(3),
    },
    {
      ...base,
      id: 'importado',
      codigo: 'IMPO1',
      importFonte: 'csv',
      importIdExterno: 'ext-1',
      atualizadoEm: haDias(4),
    },
    {
      ...base,
      ...publicado,
      id: 'do-corretor',
      codigo: 'CORR1',
      responsavelId: corretor.userId,
      finalidade: 'venda',
      status: 'pausado',
      cidade: 'Mauá',
      atualizadoEm: haDias(5),
    },
    {
      ...base,
      id: 'na-lixeira',
      codigo: 'LIXO1',
      excluidoEm: haDias(2),
      atualizadoEm: haDias(6),
    },
    { orgId: outraOrg, responsavelId: vizinha.userId, id: 'da-vizinha', codigo: 'VIZI1' },
  ]);
  await database.db.insert(listingPhoto).values([
    { orgId: org, listingId: 'venda-sa', r2Key: 'k/1', ordem: 0, capa: true, status: 'pronta' },
    { orgId: org, listingId: 'venda-sa', r2Key: 'k/2', ordem: 1, status: 'pronta' },
    { orgId: org, listingId: 'venda-sa', r2Key: 'k/3', ordem: 2, status: 'processando' },
  ]);
  const novoLead = { orgId: org, origem: 'whatsapp' as const, atribuidoA: gestora.userId };
  await database.db.insert(lead).values([
    { ...novoLead, listingId: 'venda-sa', criadoEm: haDias(3) },
    { ...novoLead, listingId: 'venda-sa', criadoEm: haDias(45), status: 'fechado' },
    { ...novoLead, listingId: 'do-corretor', atribuidoA: corretor.userId, criadoEm: haDias(1) },
  ]);
  const uso = { orgId: org, dia: dayInSaoPaulo(haDias(2)) };
  await database.db.insert(usageDaily).values([
    { ...uso, listingId: 'venda-sa', evento: 'listing_open', total: 12 },
    { ...uso, listingId: 'venda-sa', evento: 'contact_click', total: 3 },
    { ...uso, listingId: 'venda-sa', evento: 'listing_open', total: 99, dia: '2020-01-01' },
    { ...uso, listingId: null, evento: 'vitrine_view', total: 70 },
  ]);
});

afterAll(async () => {
  await Promise.all([loginAuth?.close(), loginApp?.close()]);
  await database?.drop();
});

describe('listings.list', () => {
  it('traz a carteira da organização, da mais recente para a mais antiga, sem a lixeira', async () => {
    const saida = await listar(gestora);
    expect(saida.itens.map((i) => i.codigo)).toEqual([
      'VENDA1',
      'LOCA1',
      'RASC1',
      'IMPO1',
      'CORR1',
    ]);
    expect(saida).toMatchObject({ total: 5, pagina: 1, porPagina: 20 });
    expect(saida.itens[0]).toMatchObject({
      id: 'venda-sa',
      status: 'publicado',
      preco: 650000,
      cidade: 'Santo André',
      fotosProntas: 2,
      fichas30d: 12,
      contatos30d: 3,
      leads30d: 1,
      precisaLocalizacao: false,
      excluidoEm: null,
    });
    expect(saida.resumo).toEqual({
      vitrine30d: 70,
      fichas30d: 12,
      contatos30d: 3,
      leads30d: 2,
      leadsNovos: 2,
      aRevisar: 2,
    });
  });

  it('filtra por status, finalidade, cidade, busca, fila de localização e lixeira', async () => {
    expect(codigos(await listar(gestora, { status: ['rascunho', 'pausado'] }))).toEqual([
      'CORR1',
      'IMPO1',
      'RASC1',
    ]);
    expect(codigos(await listar(gestora, { finalidade: 'locacao' }))).toEqual(['LOCA1']);
    // Sem acento e em minúsculas.
    expect(codigos(await listar(gestora, { cidade: 'santo andre' }))).toEqual(['RASC1', 'VENDA1']);
    expect(codigos(await listar(gestora, { busca: 'jardim' }))).toEqual(['VENDA1']);
    expect(codigos(await listar(gestora, { busca: 'loca1' }))).toEqual(['LOCA1']);
    expect(codigos(await listar(gestora, { busca: '%' }))).toEqual([]);
    // Sem ponto, ou importado ainda não conferido.
    expect(codigos(await listar(gestora, { precisaLocalizacao: true }))).toEqual([
      'IMPO1',
      'RASC1',
    ]);
    expect(codigos(await listar(gestora, { lixeira: true }))).toEqual(['LIXO1']);
    expect(codigos(await listar(gestora, { responsavelId: corretor.userId }))).toEqual(['CORR1']);
  });

  it('pagina', async () => {
    const saida = await listar(gestora, { pagina: 2, porPagina: 2 });
    expect(saida.itens.map((i) => i.codigo)).toEqual(['RASC1', 'IMPO1']);
    expect(saida.total).toBe(5);
  });

  it('corretor vê só os próprios imóveis e leads, até a imobiliária abrir a carteira', async () => {
    const fechada = await listar(corretor);
    expect(codigos(fechada)).toEqual(['CORR1']);
    expect(fechada.resumo).toMatchObject({ leads30d: 1, aRevisar: 0 });
    await expect(obter(corretor, 'venda-sa')).rejects.toMatchObject(falha('nao_encontrado'));

    await database.db.update(organization).set({ corretorVeCarteira: true });
    try {
      const aberta = await listar(corretor);
      expect(aberta.total).toBe(5);
      // O número de leads de imóvel alheio não aparece.
      expect(aberta.itens.find((i) => i.id === 'venda-sa')?.leads30d).toBe(0);
      expect((await obter(corretor, 'venda-sa')).podeEditar).toBe(false);
    } finally {
      await database.db.update(organization).set({ corretorVeCarteira: false });
    }
  });

  it('outra organização não aparece nem por id', async () => {
    expect(codigos(await listar(vizinha))).toEqual(['VIZI1']);
    await expect(obter(gestora, 'da-vizinha')).rejects.toMatchObject(falha('nao_encontrado'));
    await expect(excluir(gestora, ['da-vizinha'])).rejects.toMatchObject(falha('nao_encontrado'));
    await expect(
      status(vizinha, { listingIds: ['venda-sa'], status: 'pausado' }),
    ).rejects.toMatchObject(falha('nao_encontrado'));
    expect((await noBanco('venda-sa')).status).toBe('publicado');
  });
});

describe('listings.setStatus', () => {
  it('recusa o que não faz sentido', () => {
    const linha = { status: 'publicado', finalidade: 'venda', excluido: false } as const;
    expect(motivoDaRecusa(linha, 'vendido')).toBeNull();
    expect(motivoDaRecusa(linha, 'alugado')).toMatch(/locação/);
    expect(motivoDaRecusa({ ...linha, finalidade: 'locacao' }, 'vendido')).toMatch(/venda/);
    expect(motivoDaRecusa({ ...linha, status: 'rascunho' }, 'publicado')).toMatch(/revisão/);
    expect(motivoDaRecusa({ ...linha, excluido: true }, 'pausado')).toMatch(/Restaure/);
  });

  it('pausa em lote e volta ao ar confirmando a disponibilidade', async () => {
    const ids = ['venda-sa', 'locacao-sbc'];
    const { itens } = await status(gestora, { listingIds: ids, status: 'pausado' });
    expect(itens.map((i) => i.status)).toEqual(['pausado', 'pausado']);

    await status(gestora, { listingIds: ids, status: 'publicado' });
    const linha = await noBanco('venda-sa');
    expect(linha.status).toBe('publicado');
    expect(linha.confirmadoEm!.getTime()).toBeGreaterThan(AGORA.getTime() - 60_000);
  });

  it('vendido marca a data do selo; o lote inteiro falha se um imóvel não puder', async () => {
    await expect(
      status(gestora, { listingIds: ['venda-sa', 'locacao-sbc'], status: 'vendido' }),
    ).rejects.toMatchObject(falha('conflito'));
    expect((await noBanco('venda-sa')).status).toBe('publicado');

    await status(gestora, { listingIds: ['venda-sa'], status: 'vendido' });
    expect((await noBanco('venda-sa')).vendidoEm).toBeInstanceOf(Date);
    await status(gestora, { listingIds: ['venda-sa'], status: 'publicado' });
    expect(await noBanco('venda-sa')).toMatchObject({ status: 'publicado', vendidoEm: null });

    await expect(
      status(gestora, { listingIds: ['rascunho-sem-ponto'], status: 'publicado' }),
    ).rejects.toMatchObject(falha('conflito'));
  });

  it('corretor só altera o que é dele', async () => {
    await database.db.update(organization).set({ corretorVeCarteira: true });
    try {
      for (const tentativa of [
        () => status(corretor, { listingIds: ['do-corretor', 'venda-sa'], status: 'pausado' }),
        () => excluir(corretor, ['venda-sa']),
        () => duplicar(corretor, 'venda-sa'),
      ]) {
        await expect(tentativa()).rejects.toMatchObject(falha('sem_permissao'));
      }
    } finally {
      await database.db.update(organization).set({ corretorVeCarteira: false });
    }
    const { itens } = await status(corretor, { listingIds: ['do-corretor'], status: 'publicado' });
    expect(itens).toMatchObject([{ id: 'do-corretor', status: 'publicado' }]);
    await status(gestora, { listingIds: ['do-corretor'], status: 'pausado' });
  });
});

describe('lixeira e cópia', () => {
  it('excluir manda para a lixeira e restaurar devolve como estava', async () => {
    await excluir(gestora, ['locacao-sbc', 'rascunho-sem-ponto']);
    expect(codigos(await listar(gestora, { lixeira: true }))).toEqual(['LIXO1', 'LOCA1', 'RASC1']);
    expect((await listar(gestora)).total).toBe(3);
    await expect(
      status(gestora, { listingIds: ['locacao-sbc'], status: 'pausado' }),
    ).rejects.toMatchObject(falha('conflito'));

    await voltar(gestora, ['locacao-sbc', 'rascunho-sem-ponto']);
    expect(await noBanco('locacao-sbc')).toMatchObject({ status: 'publicado', excluidoEm: null });
    expect((await listar(gestora)).total).toBe(5);
  });

  it('duplicar cria um rascunho com os mesmos dados, código novo e sem fotos', async () => {
    const copia = await duplicar(gestora, 'venda-sa');
    expect(copia.listing).toMatchObject({
      status: 'rascunho',
      titulo: 'Apartamento no Jardim',
      preco: 650000,
      cidade: 'Santo André',
      geom: ponto,
      responsavelId: gestora.userId,
      publicadoEm: null,
      origemImport: null,
    });
    expect(copia.listing.id).not.toBe('venda-sa');
    expect(copia.listing.codigo).toMatch(/^[A-Z2-9]{6}$/);
    expect(copia).toMatchObject({ fotos: [], podeEditar: true, urlPublica: null });
    expect((await obter(gestora, 'venda-sa')).urlPublica).toBe(
      'https://imobiliaria-teste.imobiliary.com.br/imovel-VENDA1',
    );
    await expect(duplicar(gestora, 'na-lixeira')).rejects.toMatchObject(falha('nao_encontrado'));
    await database.db.delete(listing).where(inArray(listing.id, [copia.listing.id]));
  });

  it('códigos novos não usam caracteres ambíguos', () => {
    for (let i = 0; i < 200; i++) expect(novoCodigo()).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });
});
