// Lista de imóveis (E10-01) no Chromium, sobre o Worker construído e um banco temporário:
// 500 imóveis virtualizados, filtros, ações por teclado, lote, lixeira com desfazer e os estados
// vazio, carregando, erro e offline. Cada estado passa pelo axe e é capturado em 1280 e 375 px.
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { AxeBuilder } from '@axe-core/playwright';
import { lead, listing } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { eq, sql } from 'drizzle-orm';
import { chromium, type Browser, type Page, type Route } from 'playwright';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { criarOrganizacao } from '../../src/server/org/contas';
import { contaLogada, montarAuth } from '../auth-apoio';

const raiz = resolve(import.meta.dirname, '../..');
const capturas = resolve(process.env.CAPTURAS ?? join(raiz, 'test-results/imoveis'));
const segredo = randomBytes(32).toString('base64url');
const TOTAL = 500;
const CIDADES = ['Santo André', 'São Bernardo do Campo', 'São Caetano do Sul', 'Mauá'];
const STATUS = ['publicado', 'publicado', 'publicado', 'pausado', 'rascunho'] as const;

const problemas: string[] = [];
let database: TestDatabase;
let loginAuth: Awaited<ReturnType<typeof connectAs>>;
let loginApp: Awaited<ReturnType<typeof connectAs>>;
let browser: Browser;
let page: Page;
let origem: string;
let orgId: string;
let userId: string;
const server = createTestHarness();

beforeAll(async () => {
  mkdirSync(capturas, { recursive: true });
  database = await createTestDatabase();
  [loginAuth, loginApp] = await Promise.all([
    connectAs(database.url, 'auth'),
    connectAs(database.url, 'app'),
  ]);
  process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE = loginApp.url;
  process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_AUTH = loginAuth.url;
  await server.update({
    root: raiz,
    workers: [
      {
        configPath: 'dist/server/wrangler.json',
        vars: { AUTH_MODO: 'local', BETTER_AUTH_SECRET: segredo },
      },
    ],
  });
  const { url } = await server.listen();
  origem = url.origin;

  // A sessão nasce fora do navegador, com o mesmo segredo: o cookie vale no Worker.
  const ambiente = montarAuth(loginAuth.db, { segredo });
  const marina = await contaLogada(ambiente, 'marina@exemplo.test', 'Marina Toledo');
  userId = marina.userId;
  ({ orgId } = await criarOrganizacao(
    { auth: ambiente.auth, authDb: loginAuth.db, headers: marina.nav.headers() },
    { tipo: 'autonomo', nome: 'Marina Toledo', creciNumero: '12345', creciUf: 'SP' },
  ));

  browser = await chromium.launch().catch(() => chromium.launch({ channel: 'msedge' }));
  const contexto = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: 'pt-BR',
  });
  await contexto.addCookies(
    (marina.nav.headers().get('cookie') ?? '').split('; ').map((par) => {
      const corte = par.indexOf('=');
      return { name: par.slice(0, corte), value: par.slice(corte + 1), url: origem };
    }),
  );
  page = await contexto.newPage();
  page.setDefaultTimeout(30_000);
  page.on('pageerror', (erro) => problemas.push(`erro de página: ${erro.message}`));
});

afterAll(async () => {
  await browser?.close();
  await server.close();
  await Promise.all([loginAuth?.close(), loginApp?.close()]);
  await database?.drop();
});

const DIA = 86_400_000;

/** 500 imóveis variados; o primeiro tem título e bairro longos (conteúdo longo, §8). */
async function semear() {
  const linhas = Array.from({ length: TOTAL }, (_, i) => {
    const n = i + 1;
    const status = STATUS[i % STATUS.length]!;
    const locacao = i % 4 === 0;
    return {
      id: `imovel-${n}`,
      orgId,
      responsavelId: userId,
      codigo: `M${String(n).padStart(4, '0')}`,
      status,
      finalidade: locacao ? ('locacao' as const) : ('venda' as const),
      tipo: 'apartamento' as const,
      titulo:
        n === 1
          ? 'Apartamento amplo com varanda gourmet, três suítes e vista livre para o Parque Central no coração do Bairro Jardim'
          : `Apartamento ${n} no Jardim`,
      preco: locacao ? 2500 + n : 400_000 + n * 1000,
      bairro: n === 1 ? 'Vila Nossa Senhora das Vitórias de Santo André' : 'Jardim',
      cidade: CIDADES[i % CIDADES.length]!,
      // Um em cada dez ainda não foi marcado no mapa.
      geom: i % 10 === 9 ? null : { lat: -23.66, lon: -46.53 },
      publicadoEm: status === 'rascunho' ? null : new Date(Date.now() - 40 * DIA),
      atualizadoEm: new Date(Date.now() - i * 60_000),
    };
  });
  for (let i = 0; i < linhas.length; i += 100) {
    await database.db.insert(listing).values(linhas.slice(i, i + 100));
  }
  await database.db.insert(listing).values({
    id: 'na-lixeira',
    orgId,
    responsavelId: userId,
    codigo: 'LIXO1',
    titulo: 'Casa já excluída',
    excluidoEm: new Date(),
  });
  await database.db.insert(lead).values(
    [1, 1, 1, 2].map((n) => ({
      orgId,
      listingId: `imovel-${n}`,
      origem: 'whatsapp' as const,
      atribuidoA: userId,
    })),
  );
}

const titulo = (nome: string) => page.getByRole('heading', { name: nome, exact: true });
const botao = (nome: string) => page.getByRole('button', { name: nome, exact: true });
const chip = botao;
const linhasNoDom = () => page.locator('.imoveis-corpo [role="row"]');
const pronta = () => page.locator('main.imoveis[data-pronto]').waitFor();
const aviso = (texto: string) => page.getByRole('status').filter({ hasText: texto }).first();
const noBanco = async (id: string) =>
  (await database.db.select().from(listing).where(eq(listing.id, id)))[0]!;

async function abrir(caminho = '/imoveis') {
  await page.goto(new URL(caminho, origem).toString());
  await pronta();
}

/** Lista suspensa do `@imobiliary/ui`. */
async function escolher(rotulo: string, opcao: string) {
  await page.getByRole('combobox', { name: rotulo }).click();
  await page.getByRole('option', { name: opcao, exact: true }).click();
  await pronta();
}

async function semViolacoes(nome: string) {
  await page.evaluate(() => document.fonts.ready);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map((v) => `${nome}: ${v.id} (${v.nodes.map((n) => n.target.join(' ')).join()})`),
  ).toEqual([]);
}

/** Axe (WCAG 2.2 AA, com contraste) e captura nas duas larguras, sem rolagem horizontal. */
async function conferir(nome: string) {
  await semViolacoes(nome);
  await page.screenshot({ path: join(capturas, `${nome}.png`) });
  await page.setViewportSize({ width: 375, height: 740 });
  await page.waitForFunction(() => window.innerWidth === 375);
  const sobra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sobra, `${nome}: rolagem horizontal em 375 px`).toBeLessThanOrEqual(0);
  await semViolacoes(`${nome}--375`);
  await page.screenshot({ path: join(capturas, `${nome}--375.png`) });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForFunction(() => window.innerWidth === 1280);
}

describe('lista de imóveis', () => {
  it('carteira vazia convida a cadastrar', async () => {
    await abrir();
    await titulo('Imóveis').waitFor();
    await titulo('Nenhum imóvel cadastrado').waitFor();
    await conferir('01-vazia');
  });

  it('500 imóveis: poucas linhas no DOM, rolagem até o fim sem travar', async () => {
    await semear();
    await abrir();
    const tabela = page.getByRole('table', { name: 'Imóveis' });
    expect(await tabela.getAttribute('aria-rowcount')).toBe(String(TOTAL + 1));
    expect(await linhasNoDom().count()).toBeLessThan(40);
    await page.getByRole('link', { name: /^Apartamento amplo com varanda/ }).waitFor();
    await conferir('02-lista-500');

    // Desce a lista inteira em passos de uma tela, medindo o maior intervalo entre quadros.
    const medida = await page.evaluate(async () => {
      const quadro = () => new Promise<number>((ok) => requestAnimationFrame(ok));
      let pior = 0;
      let maximoDeLinhas = 0;
      let antes = await quadro();
      while (window.scrollY + window.innerHeight < document.documentElement.scrollHeight - 1) {
        window.scrollBy(0, window.innerHeight);
        const agora = await quadro();
        pior = Math.max(pior, agora - antes);
        antes = await quadro();
        maximoDeLinhas = Math.max(
          maximoDeLinhas,
          document.querySelectorAll('.imoveis-corpo [role="row"]').length,
        );
      }
      return { pior, maximoDeLinhas, altura: document.documentElement.scrollHeight };
    });
    // Fica junto das capturas: é a medida que vai para o PR.
    writeFileSync(join(capturas, 'medida-500.json'), JSON.stringify(medida));
    expect(medida.altura).toBeGreaterThan(TOTAL * 72);
    expect(medida.maximoDeLinhas).toBeLessThan(40);
    // Folga para máquina dividida; travar seria passar de segundos.
    expect(medida.pior).toBeLessThan(500);
    await page.getByRole('row', { name: /Apartamento 500 no Jardim/ }).waitFor();
    expect(
      await page
        .getByRole('row', { name: /Apartamento 500 no Jardim/ })
        .getAttribute('aria-rowindex'),
    ).toBe(String(TOTAL + 1));
    await page.screenshot({ path: join(capturas, '03-fim-da-lista.png') });

    // No celular a mesma lista vira cartões, também virtualizados.
    await page.setViewportSize({ width: 375, height: 740 });
    await abrir();
    expect(await linhasNoDom().count()).toBeLessThan(40);
    const caixa = await linhasNoDom().first().boundingBox();
    expect(caixa?.height).toBe(148);
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  it('filtra por status, finalidade, cidade e fila de localização', async () => {
    await abrir();
    await chip('Pausado').click();
    await pronta();
    const tabela = page.getByRole('table', { name: 'Imóveis' });
    await expect.poll(() => tabela.getAttribute('aria-rowcount')).toBe('101');
    expect(new URL(page.url()).searchParams.get('status')).toContain('pausado');

    await escolher('Finalidade', 'Locação');
    await expect.poll(() => tabela.getAttribute('aria-rowcount')).toBe('26');
    // Nenhuma locação pausada em Mauá.
    await escolher('Cidade', 'Mauá');
    await titulo('Nenhum imóvel com esses filtros').waitFor();
    await conferir('04-filtros-sem-resultado');

    await botao('Limpar filtros').click();
    await pronta();
    await expect.poll(() => tabela.getAttribute('aria-rowcount')).toBe(String(TOTAL + 1));

    await chip('Sem localização').click();
    await pronta();
    await expect.poll(() => tabela.getAttribute('aria-rowcount')).toBe('51');
    await conferir('05-fila-localizacao');
  });

  it('seleciona e pausa em lote só com o teclado', async () => {
    await abrir('/imoveis?status=%5B%22publicado%22%5D');
    const primeira = page.getByRole('checkbox', { name: /^Selecionar Apartamento amplo/ });
    await primeira.focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('Tab'); // título
    await page.keyboard.press('Tab'); // ações da linha
    await page.keyboard.press('Tab'); // caixa da linha seguinte
    await page.keyboard.press('Space');
    await page.getByRole('region', { name: 'Ações em lote' }).getByText('2 selecionados').waitFor();
    await conferir('06-lote');

    await botao('Pausar').focus();
    await page.keyboard.press('Enter');
    await aviso('2 imóveis: pausado').waitFor();
    expect((await noBanco('imovel-1')).status).toBe('pausado');
    expect((await noBanco('imovel-2')).status).toBe('pausado');
    await expect.poll(() => page.getByRole('region', { name: 'Ações em lote' }).count()).toBe(0);
  });

  it('ações da linha: reativar, vender, duplicar e excluir com desfazer', async () => {
    await abrir();
    await botao('Ações de Apartamento 2 no Jardim').click();
    const menu = page.getByRole('dialog', { name: 'Apartamento 2 no Jardim' });
    await menu.getByRole('link', { name: 'Editar' }).waitFor();
    // Pausado e à venda: não oferece pausar de novo nem alugar.
    const oferecidas = await menu
      .locator('.imoveis-menu button')
      .evaluateAll((botoes) => botoes.map((b) => b.textContent));
    expect(oferecidas).toEqual(['Duplicar', 'Reativar', 'Marcar vendido', 'Excluir']);
    await conferir('07-acoes-da-linha');
    await menu.getByRole('button', { name: 'Reativar' }).click();
    await aviso('1 imóvel: no ar').waitFor();
    expect((await noBanco('imovel-2')).status).toBe('publicado');

    await botao('Ações de Apartamento 2 no Jardim').click();
    await page.getByRole('button', { name: 'Marcar vendido' }).click();
    await aviso('1 imóvel: vendido').waitFor();
    expect(await noBanco('imovel-2')).toMatchObject({ status: 'vendido' });

    await botao('Ações de Apartamento 2 no Jardim').click();
    await page.getByRole('button', { name: 'Duplicar' }).click();
    await aviso('Cópia criada em rascunho').waitFor();
    // A cópia é o 501º imóvel: passa de uma página e a paginação aparece.
    await page.getByRole('navigation', { name: 'Páginas' }).getByText('500 de 501').waitFor();
    const [copias] = await database.db
      .select({ total: sql<number>`count(*)::int` })
      .from(listing)
      .where(eq(listing.titulo, 'Apartamento 2 no Jardim'));
    expect(copias?.total).toBe(2);

    await botao('Ações de Apartamento 3 no Jardim').click();
    await page.getByRole('button', { name: 'Excluir' }).click();
    await aviso('1 imóvel na lixeira').waitFor();
    expect((await noBanco('imovel-3')).excluidoEm).toBeInstanceOf(Date);
    await conferir('08-excluido-com-desfazer');
    await botao('Desfazer').click();
    await aviso('Exclusão desfeita').waitFor();
    expect(await noBanco('imovel-3')).toMatchObject({ status: 'publicado', excluidoEm: null });
  });

  it('lixeira lista e restaura', async () => {
    await abrir();
    await chip('Lixeira').click();
    await pronta();
    await page.getByRole('row', { name: /Casa já excluída/ }).waitFor();
    await conferir('09-lixeira');
    await page.getByRole('checkbox', { name: 'Selecionar todos' }).click();
    await botao('Restaurar').click();
    await aviso('1 imóvel restaurado').waitFor();
    await titulo('Lixeira vazia').waitFor();
    expect((await noBanco('na-lixeira')).excluidoEm).toBeNull();
  });

  it('carregando, erro com tentar de novo e sem conexão', async () => {
    await abrir();
    const chamadas = '**/_serverFn/**';
    // Só a chamada da lista: a guarda do painel (E09) segue respondendo.
    const daLista = (rota: Route) => rota.request().postData()?.includes('porPagina') ?? false;
    // Resposta lenta: o esqueleto aparece e a tela avisa que está ocupada.
    await page.route(chamadas, async (rota) => {
      if (daLista(rota)) await new Promise((ok) => setTimeout(ok, 2500));
      await rota.continue();
    });
    await chip('Rascunho').click();
    await page.getByText('Carregando imóveis').waitFor();
    await page.screenshot({ path: join(capturas, '10-carregando.png') });
    await pronta();
    await page.unroute(chamadas);

    // Um filtro ainda não visitado: sem dado antigo para mostrar no lugar do erro.
    await page.route(chamadas, (rota) => (daLista(rota) ? rota.abort() : rota.continue()));
    await chip('Vendido').click();
    await titulo('Não foi possível carregar').waitFor();
    await conferir('11-erro');
    await page.unroute(chamadas);
    await botao('Tentar de novo').click();
    await page.getByRole('table', { name: 'Imóveis' }).waitFor();

    await page.context().setOffline(true);
    await page.getByText('Sem conexão').waitFor();
    await page.screenshot({ path: join(capturas, '12-sem-conexao.png') });
    await page.context().setOffline(false);
  });

  it('nenhum erro de página no caminho', () => {
    expect(problemas).toEqual([]);
  });
});
