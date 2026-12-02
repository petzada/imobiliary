// Anúncio sempre verdadeiro (E10-06) no Chromium, sobre o Worker construído: o aviso e a
// confirmação na lista, o prazo na lixeira e a página do link de um clique, sem login. Cada
// estado passa pelo axe e é capturado em 1280 e 375 px.
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { AxeBuilder } from '@axe-core/playwright';
import { listing } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { assinarDisponibilidade, caminhoDoLink, diasAntes } from '@imobiliary/shared/lifecycle';
import { eq } from 'drizzle-orm';
import { chromium, type Browser, type Page } from 'playwright';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { criarOrganizacao } from '../../src/server/org/contas';
import { contaLogada, montarAuth } from '../auth-apoio';

const raiz = resolve(import.meta.dirname, '../..');
const capturas = resolve(process.env.CAPTURAS ?? join(raiz, 'test-results/disponibilidade'));
const segredo = randomBytes(32).toString('base64url');
const segredoDoLink = randomBytes(32).toString('base64url');

const problemas: string[] = [];
let database: TestDatabase;
let loginAuth: Awaited<ReturnType<typeof connectAs>>;
let loginApp: Awaited<ReturnType<typeof connectAs>>;
let browser: Browser;
let painel: Page;
/** Sem cookie nenhum: é quem tocou no link no WhatsApp. */
let visita: Page;
let origem: string;
let orgId: string;
let userId: string;
const server = createTestHarness();

const haDias = (dias: number) => diasAntes(new Date(), dias);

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
        vars: { AUTH_MODO: 'local', BETTER_AUTH_SECRET: segredo, LINK_SECRET: segredoDoLink },
      },
    ],
  });
  const { url } = await server.listen();
  origem = url.origin;

  const ambiente = montarAuth(loginAuth.db, { segredo });
  const marina = await contaLogada(ambiente, 'marina@exemplo.test', 'Marina Toledo');
  userId = marina.userId;
  ({ orgId } = await criarOrganizacao(
    { auth: ambiente.auth, authDb: loginAuth.db, headers: marina.nav.headers() },
    { tipo: 'autonomo', nome: 'Marina Toledo', creciNumero: '12345', creciUf: 'SP' },
  ));

  const parado = {
    orgId,
    responsavelId: userId,
    status: 'publicado' as const,
    finalidade: 'venda' as const,
    preco: 650000,
    bairro: 'Jardim',
    cidade: 'Santo André',
    geom: { lat: -23.66, lon: -46.53 },
    publicadoEm: haDias(65),
    atualizadoEm: haDias(65),
  };
  await database.db.insert(listing).values([
    { ...parado, id: 'na-lista', codigo: 'LISTA1', titulo: 'Apartamento parado há dois meses' },
    { ...parado, id: 'no-link', codigo: 'LINK1', titulo: 'Sobrado com quintal na Vila Assunção' },
    { ...parado, id: 'pausado', codigo: 'PAUS1', titulo: 'Casa pausada', status: 'pausado' },
    {
      ...parado,
      id: 'na-lixeira',
      codigo: 'LIXO1',
      titulo: 'Casa excluída',
      excluidoEm: haDias(2),
    },
  ]);

  browser = await chromium.launch().catch(() => chromium.launch({ channel: 'msedge' }));
  const opcoes = { viewport: { width: 1280, height: 800 }, locale: 'pt-BR' };
  const logado = await browser.newContext(opcoes);
  await logado.addCookies(
    (marina.nav.headers().get('cookie') ?? '').split('; ').map((par) => {
      const corte = par.indexOf('=');
      return { name: par.slice(0, corte), value: par.slice(corte + 1), url: origem };
    }),
  );
  painel = await logado.newPage();
  visita = await (await browser.newContext(opcoes)).newPage();
  for (const page of [painel, visita]) {
    page.setDefaultTimeout(30_000);
    page.on('pageerror', (erro) => problemas.push(`erro de página: ${erro.message}`));
    page.on('response', (r) => {
      // 304 é o cache do navegador; falha é 4xx ou 5xx.
      if (r.url().endsWith('.css') && r.status() >= 400) problemas.push(`estilo ${r.status()}`);
    });
  }
});

afterAll(async () => {
  await browser?.close();
  await server.close();
  await Promise.all([loginAuth?.close(), loginApp?.close()]);
  await database?.drop();
});

const noBanco = async (id: string) =>
  (await database.db.select().from(listing).where(eq(listing.id, id)))[0]!;
const titulo = (page: Page, nome: string) => page.getByRole('heading', { name: nome, exact: true });
const pronta = () => painel.locator('main.imoveis[data-pronto]').waitFor();
const link = async (listingId: string, emitidoEm = haDias(5)) =>
  new URL(
    caminhoDoLink(
      await assinarDisponibilidade(segredoDoLink, { orgId, listingId, userId }, emitidoEm),
    ),
    origem,
  ).toString();

/** Axe (WCAG 2.2 AA, com contraste) e captura nas duas larguras, sem rolagem horizontal. */
async function conferir(page: Page, nome: string) {
  const semViolacoes = async (rotulo: string) => {
    await page.evaluate(() => document.fonts.ready);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      violations.map(
        (v) => `${rotulo}: ${v.id} (${v.nodes.map((n) => n.target.join(' ')).join()})`,
      ),
    ).toEqual([]);
  };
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

describe('lista', () => {
  it('avisa o anúncio parado e confirma pelo menu', async () => {
    await painel.goto(new URL('/imoveis', origem).toString());
    await pronta();
    const linha = painel.getByRole('row', { name: /Apartamento parado há dois meses/ });
    await linha.getByText('Confirmar', { exact: false }).waitFor();
    await conferir(painel, '01-lista-com-aviso');

    await painel
      .getByRole('button', { name: 'Ações de Apartamento parado há dois meses', exact: true })
      .click();
    await painel
      .getByRole('dialog')
      .getByRole('button', { name: 'Confirmar disponibilidade' })
      .click();
    await painel.getByRole('status').filter({ hasText: 'Disponibilidade confirmada' }).waitFor();
    expect((await noBanco('na-lista')).confirmadoEm).toBeInstanceOf(Date);
    await expect.poll(() => linha.locator('[data-parado]').count()).toBe(0);
  });

  it('a lixeira diz quando o imóvel sai dela', async () => {
    await painel.goto(new URL('/imoveis?lixeira=true', origem).toString());
    await pronta();
    await painel
      .getByRole('row', { name: /Casa excluída/ })
      .getByText('28 dias')
      .waitFor();
    await conferir(painel, '02-lixeira');
  });
});

describe('link de um clique', () => {
  it('abrir não confirma; o botão confirma, sem login', async () => {
    const endereco = await link('no-link');
    // A prévia do WhatsApp busca a página: nada pode mudar.
    const previa = await fetch(endereco);
    expect(previa.status).toBe(200);
    expect(previa.headers.get('cache-control')).toBe('no-store');
    expect(previa.headers.get('referrer-policy')).toBe('no-referrer');

    expect((await visita.goto(endereco))?.status()).toBe(200);
    await titulo(visita, 'Ainda está disponível?').waitFor();
    await visita.getByText('Sobrado com quintal na Vila Assunção').waitFor();
    expect((await noBanco('no-link')).confirmadoEm).toBeNull();
    await conferir(visita, '03-link-pergunta');

    await visita.getByRole('button', { name: 'Sim, está disponível' }).click();
    await titulo(visita, 'Disponibilidade confirmada').waitFor();
    const confirmado = (await noBanco('no-link')).confirmadoEm;
    expect(confirmado).toBeInstanceOf(Date);
    await conferir(visita, '04-link-confirmado');

    // Recarregar e reenviar não gravam de novo.
    await visita.reload();
    await titulo(visita, 'Disponibilidade confirmada').waitFor();
    expect((await fetch(endereco, { method: 'POST' })).status).toBe(200);
    expect((await noBanco('no-link')).confirmadoEm).toEqual(confirmado);
  });

  it('pausado, vencido e inválido não gravam', async () => {
    expect((await visita.goto(await link('pausado')))?.status()).toBe(200);
    await titulo(visita, 'Anúncio pausado').waitFor();
    await conferir(visita, '05-link-pausado');
    expect((await fetch(await link('pausado'), { method: 'POST' })).status).toBe(409);

    expect((await visita.goto(await link('no-link', haDias(31))))?.status()).toBe(410);
    await titulo(visita, 'Link expirado').waitFor();
    await conferir(visita, '06-link-expirado');

    const falso = new URL(caminhoDoLink('token-de-demonstracao'), origem).toString();
    expect((await visita.goto(falso))?.status()).toBe(404);
    await titulo(visita, 'Link inválido').waitFor();
    expect((await fetch(falso, { method: 'POST' })).status).toBe(404);
    expect((await noBanco('pausado')).status).toBe('pausado');
  });

  it('nenhum erro de página no caminho', () => {
    expect(problemas).toEqual([]);
  });
});
