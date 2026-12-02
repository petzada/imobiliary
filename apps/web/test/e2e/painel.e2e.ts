// Moldura e início do painel (E09-06) no Chromium, sobre o app construído: todas as rotas dentro
// do layout, teclado, 375 px, estados do início, troca de organização e saída. Cada estado passa
// pelo axe. Capturas: `CAPTURAS=<pasta>`.
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { AxeBuilder } from '@axe-core/playwright';
import { rateLimit } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { chromium, type Browser, type Page } from 'playwright';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { criarOrganizacao } from '../../src/server/org/contas';
import { contaLogada, montarAuth } from '../auth-apoio';

vi.spyOn(console, 'info').mockImplementation(() => undefined);

const raiz = resolve(import.meta.dirname, '../..');
const capturas = resolve(process.env.CAPTURAS ?? join(raiz, 'test-results/painel'));
const AGENCIA = 'Imobiliária Vasconcelos de Albuquerque e Associados do Grande ABC';
const ROTAS = [
  ['/painel', 'Início'],
  ['/imoveis', 'Imóveis'],
  ['/leads', 'Leads'],
  ['/visitas', 'Visitas'],
  ['/importar', 'Importar'],
  ['/dominio', 'Domínio'],
  ['/plano', 'Plano'],
  ['/perfil', 'Perfil'],
  ['/ajuda', 'Ajuda'],
] as const;
const CELULAR = { width: 375, height: 740 };
const DESKTOP = { width: 1280, height: 800 };
const problemas: string[] = [];

let database: TestDatabase;
let loginAuth: Awaited<ReturnType<typeof connectAs>>;
let loginApp: Awaited<ReturnType<typeof connectAs>>;
let browser: Browser;
let page: Page;
let origem: string;
let porta: string;
let marina: { email: string; senha: string };
const server = createTestHarness();

beforeAll(async () => {
  mkdirSync(capturas, { recursive: true });
  database = await createTestDatabase();
  [loginAuth, loginApp] = await Promise.all([
    connectAs(database.url, 'auth'),
    connectAs(database.url, 'app'),
  ]);
  const segredo = randomBytes(32).toString('base64url');
  const ambiente = montarAuth(loginAuth.db, { segredo });
  const conta = await contaLogada(ambiente, 'marina@exemplo.test', 'Marina Toledo');
  // A mais antiga (autônoma) é a selecionada ao entrar.
  for (const [tipo, nome] of [
    ['autonomo', 'Marina Toledo'],
    ['imobiliaria', AGENCIA],
  ] as const) {
    await criarOrganizacao(
      { auth: ambiente.auth, authDb: loginAuth.db, headers: conta.nav.headers() },
      { tipo, nome, creciNumero: '12345', creciUf: 'SP' },
    );
  }
  marina = conta;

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
  porta = url.port;
  await database.db.delete(rateLimit);

  browser = await chromium.launch().catch(() => chromium.launch({ channel: 'msedge' }));
  const contexto = await browser.newContext({ viewport: DESKTOP, locale: 'pt-BR' });
  page = await contexto.newPage();
  page.setDefaultTimeout(30_000);
  page.on('pageerror', (erro) => problemas.push(erro.message));
});

afterAll(async () => {
  await browser?.close();
  await server.close().catch(() => undefined);
  await Promise.all([loginAuth?.close(), loginApp?.close()]);
  await database?.drop();
});

const titulo = (nome: string) => page.getByRole('heading', { level: 1, name: nome, exact: true });
const nav = () => page.getByRole('navigation', { name: 'Painel' });
const elo = (nome: string) => nav().getByRole('link', { name: nome, exact: true });
const botao = (nome: string) => page.getByRole('button', { name: nome, exact: true });
const inicioPronto = () => page.locator('main[data-ok="painel"][data-pronto]').waitFor();
const focado = () => page.evaluate(() => document.activeElement?.textContent?.trim());
const caminho = () => new URL(page.url()).pathname;

async function conferir(nome: string) {
  await page.evaluate(() => document.fonts.ready);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map((v) => `${nome}: ${v.id} (${v.nodes.map((n) => n.target.join(' ')).join()})`),
  ).toEqual([]);
  const sobra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sobra, `${nome}: rolagem horizontal`).toBeLessThanOrEqual(0);
  // Capturas leves: só a área visível.
  await page.screenshot({ path: join(capturas, `${nome}.png`) });
}

/** Em 1280 e em 375 px. */
async function conferirNosDois(nome: string) {
  await conferir(nome);
  await page.setViewportSize(CELULAR);
  await conferir(`${nome}--375`);
  await page.setViewportSize(DESKTOP);
}

describe('moldura do painel', () => {
  it('sem sessão, a entrada não tem navegação', async () => {
    await page.goto(`${origem}/ajuda`);
    await titulo('Entrar').waitFor();
    expect(caminho()).toBe('/entrar');
    expect(await nav().count()).toBe(0);

    await page.locator('main[data-pronto]').waitFor();
    await page.getByLabel('E-mail', { exact: true }).fill(marina.email);
    await page.getByLabel('Senha', { exact: true }).fill(marina.senha);
    await botao('Entrar').click();
    await page.locator('main[data-ok="painel/ajuda"]').waitFor();
    await nav().waitFor();
  });

  it('todas as rotas abrem dentro do layout, com o item atual marcado', async () => {
    for (const [rota, rotulo] of ROTAS) {
      await page.goto(`${origem}${rota}`);
      await nav().waitFor();
      expect(await page.locator('main').count(), rota).toBe(1);
      expect(await page.locator('#conteudo main').count(), rota).toBe(1);
      const atual = nav().locator('[aria-current="page"]');
      expect(await atual.allInnerTexts(), rota).toEqual([rotulo]);
    }
    // Autônomo não tem equipe.
    expect(await elo('Equipe').count()).toBe(0);
    await conferirNosDois('02-provisoria');
  });

  it('início com pendentes e o estado vazio dos números', async () => {
    await page.goto(`${origem}/painel`);
    await inicioPronto();
    await titulo('Marina Toledo').waitFor();
    await page.getByRole('heading', { level: 3, name: 'Sem números por enquanto' }).waitFor();
    const principal = page.getByRole('main');
    for (const [nome, destino] of [
      ['Imóveis a revisar', '/imoveis'],
      ['Leads novos', '/leads'],
      ['Cadastrar imóvel', '/imoveis'],
    ] as const) {
      expect(await principal.getByRole('link', { name: nome }).getAttribute('href')).toBe(destino);
    }
    await conferirNosDois('01-inicio');
  });

  it('teclado no desktop: pular para o conteúdo e navegar', async () => {
    await page.goto(`${origem}/painel`);
    await inicioPronto();
    await page.keyboard.press('Tab');
    expect(await focado()).toBe('Ir para o conteúdo');
    await page.screenshot({ path: join(capturas, '03-pular.png') });
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('conteudo');

    await page.goto(`${origem}/painel`);
    await inicioPronto();
    const ordem: string[] = [];
    for (let i = 0; i < 15; i++) {
      await page.keyboard.press('Tab');
      ordem.push((await focado()) ?? '');
    }
    expect(ordem).toEqual([
      'Ir para o conteúdo',
      'Imobiliary',
      'Marina Toledo', // troca de organização
      'Início',
      'Imóveis',
      'Leads',
      'Visitas',
      'Importar',
      'Domínio',
      'Plano',
      'Perfil',
      'Ajuda',
      'Nova organização',
      'Segurança',
      'Sair',
    ]);
    // O foco é visível em cada item.
    await elo('Leads').focus();
    const anel = await elo('Leads').evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(anel).toBe('solid');
    await page.keyboard.press('Enter');
    await page.locator('main[data-ok="painel/leads"]').waitFor();
    expect(await elo('Leads').getAttribute('aria-current')).toBe('page');
  });

  it('celular: barra na zona do polegar e "Mais" pelo teclado', async () => {
    await page.setViewportSize(CELULAR);
    await page.goto(`${origem}/painel`);
    await inicioPronto();
    const metade = CELULAR.height / 2;
    const barra = (await nav().boundingBox())!;
    expect(barra.y).toBeGreaterThan(metade);
    expect(barra.y + barra.height).toBeCloseTo(CELULAR.height, 0);
    const acao = (await page.getByRole('link', { name: 'Cadastrar imóvel' }).boundingBox())!;
    expect(acao.y).toBeGreaterThan(metade);
    expect(acao.y + acao.height).toBeLessThanOrEqual(barra.y);
    for (const nome of ['Início', 'Imóveis', 'Leads', 'Visitas']) {
      const alvo = (await elo(nome).boundingBox())!;
      expect(Math.min(alvo.width, alvo.height), nome).toBeGreaterThanOrEqual(44);
    }
    // O que não cabe na barra não fica escondido: está em "Mais".
    expect(await elo('Perfil').count()).toBe(0);

    await botao('Mais').focus();
    await page.keyboard.press('Enter');
    const mais = page.getByRole('dialog', { name: 'Mais' });
    await mais.waitFor();
    await conferir('04-mais--375');
    await page.keyboard.press('Escape');
    await mais.waitFor({ state: 'detached' });
    expect(await focado()).toBe('Mais');

    await botao('Mais').click();
    await mais.getByRole('link', { name: 'Perfil', exact: true }).click();
    await page.locator('main[data-ok="painel/perfil"]').waitFor();
    expect(await mais.count()).toBe(0);
    await page.setViewportSize(DESKTOP);
  });

  it('início carregando e com erro, com "Tentar de novo"', async () => {
    await page.goto(`${origem}/imoveis`);
    await nav().waitFor();
    // Descobre o pedido que carrega o início (o outro é a guarda da sessão).
    const pedidos: string[] = [];
    const ouvir = async (resposta: import('playwright').Response) => {
      if (resposta.request().resourceType() !== 'fetch') return;
      const corpo = await resposta.text().catch(() => '');
      if (corpo.includes('vitrineUrl')) pedidos.push(resposta.url());
    };
    page.on('response', (r) => void ouvir(r));
    await elo('Início').click();
    await inicioPronto();
    await expect.poll(() => pedidos.length).toBeGreaterThan(0);
    const doInicio = new URL(pedidos[0]!).pathname;

    // Recarga completa: o roteador não tem o início guardado.
    await page.goto(`${origem}/imoveis`);
    await nav().waitFor();
    let soltar = () => {};
    const preso = new Promise<void>((pronto) => (soltar = pronto));
    const ehDoInicio = (url: URL) => url.pathname === doInicio;
    await page.route(ehDoInicio, async (rota) => {
      await preso;
      await rota.abort();
    });
    await elo('Início').click();
    await page.getByRole('status').filter({ hasText: 'Carregando' }).waitFor();
    await titulo('Marina Toledo').waitFor();
    await conferirNosDois('05-inicio-carregando');

    soltar();
    await page.getByRole('alert').getByText('Não foi possível carregar').waitFor();
    await conferirNosDois('06-inicio-erro');

    await page.unroute(ehDoInicio);
    await botao('Tentar de novo').click();
    await inicioPronto();
    await page.getByText('marina-toledo.imobiliary.com.br').waitFor();
  });

  it('troca de organização no cabeçalho; imobiliária tem Equipe', async () => {
    await page.goto(`${origem}/leads`);
    await page.getByRole('combobox', { name: 'Organização' }).click();
    await page.getByRole('option', { name: AGENCIA, exact: true }).click();
    await titulo(AGENCIA).waitFor();
    await inicioPronto();
    await elo('Equipe').click();
    await page.locator('main[data-ok="painel/equipe"]').waitFor();
    expect(await elo('Equipe').getAttribute('aria-current')).toBe('page');
    await page.goto(`${origem}/painel`);
    await inicioPronto();
    // Nome longo não alarga a tela.
    await conferirNosDois('07-nome-longo');
  });

  it('fluxos de tela cheia ficam sem navegação', async () => {
    for (const rota of ['/onboarding', '/cadastro/organizacao']) {
      await page.goto(`${origem}${rota}`);
      await page.locator('main').waitFor();
      expect(await nav().count(), rota).toBe(0);
    }
  });

  it('a vitrine não baixa a moldura do painel', async () => {
    const scripts: Promise<string>[] = [];
    const ouvir = (resposta: import('playwright').Response) => {
      if (resposta.request().resourceType() === 'script') scripts.push(resposta.text());
    };
    page.on('response', ouvir);
    await page.goto(`http://marina-toledo.localhost:${porta}/`, { waitUntil: 'networkidle' });
    page.off('response', ouvir);
    const baixado = (await Promise.all(scripts)).join('\n');
    expect(baixado.length).toBeGreaterThan(1000);
    for (const marca of ['painel-lateral', 'Ir para o conteúdo', 'Imóveis a revisar']) {
      expect(baixado.includes(marca), marca).toBe(false);
    }
  });

  it('sair pela navegação', async () => {
    await page.goto(`${origem}/painel`);
    await inicioPronto();
    await nav().getByRole('button', { name: 'Sair' }).click();
    await titulo('Entrar').waitFor();
    await page.goto(`${origem}/painel`);
    await titulo('Entrar').waitFor();
  });

  it('sem erros de página', () => {
    expect(problemas).toEqual([]);
  });
});
