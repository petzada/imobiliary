// Equipe e convite no Chromium, sobre o Worker construído: convidar → aceitar pelo link →
// remover com reatribuição. Cada estado passa pelo axe e é capturado em 1280 e 375 px.
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { AxeBuilder } from '@axe-core/playwright';
import { invitation, listing, rateLimit } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { desc, eq } from 'drizzle-orm';
import { chromium, type Browser, type Page } from 'playwright';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { criarOrganizacao } from '../../src/server/org/contas';
import { contaLogada, montarAuth } from '../auth-apoio';

vi.spyOn(console, 'info').mockImplementation(() => undefined);

const raiz = resolve(import.meta.dirname, '../..');
const capturas = resolve(process.env.CAPTURAS ?? join(raiz, 'test-results/equipe'));
const segredo = randomBytes(32).toString('base64url');
const NOME_LONGO = 'Beatriz Vasconcelos de Albuquerque Montenegro';

let database: TestDatabase;
let logins: Awaited<ReturnType<typeof connectAs>>[] = [];
let ambiente: ReturnType<typeof montarAuth>;
let browser: Browser;
let page: Page;
let origem: string;
const problemas: string[] = [];
const server = createTestHarness();

type Pessoa = Awaited<ReturnType<typeof contaLogada>>;
let dona: Pessoa;
let bia: Pessoa;
let solo: Pessoa;
let imobiliaria: string;

beforeAll(async () => {
  mkdirSync(capturas, { recursive: true });
  database = await createTestDatabase();
  logins = await Promise.all([connectAs(database.url, 'app'), connectAs(database.url, 'auth')]);
  const [app, auth] = logins;
  ambiente = montarAuth(auth!.db, { segredo });
  dona = await contaLogada(ambiente, 'dona@exemplo.test', 'Marina Toledo');
  bia = await contaLogada(ambiente, 'beatriz.albuquerque.montenegro@exemplo.test', NOME_LONGO);
  solo = await contaLogada(ambiente, 'solo@exemplo.test', 'Caio Prado');
  const org = (quem: Pessoa, tipo: 'autonomo' | 'imobiliaria', nome: string) =>
    criarOrganizacao(
      { auth: ambiente.auth, authDb: auth!.db, headers: quem.nav.headers() },
      { tipo, nome, creciNumero: '12345', creciUf: 'SP' },
    );
  imobiliaria = (await org(dona, 'imobiliaria', 'Toledo Imóveis')).orgId;
  await org(solo, 'autonomo', 'Caio Prado');

  process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE = app!.url;
  process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_AUTH = auth!.url;
  await server.update({
    root: raiz,
    workers: [
      {
        configPath: 'dist/server/wrangler.json',
        vars: { AUTH_MODO: 'local', BETTER_AUTH_SECRET: segredo },
      },
    ],
  });
  origem = (await server.listen()).url.origin;
  browser = await chromium.launch().catch(() => chromium.launch({ channel: 'msedge' }));
  const contexto = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  page = await contexto.newPage();
  page.setDefaultTimeout(30_000);
  page.on('pageerror', (erro) => problemas.push(`erro de página: ${erro.message}`));
  page.on('request', (pedido) => {
    const url = pedido.url();
    if (![origem, 'data:'].some((de) => url.startsWith(de))) problemas.push(`externo: ${url}`);
  });
});

afterAll(async () => {
  await browser?.close();
  await server.close();
  await Promise.all(logins.map((l) => l.close()));
  await database?.drop();
});

beforeEach(async () => {
  await database.db.delete(rateLimit);
});

const titulo = (nome: string) => page.getByRole('heading', { level: 1, name: nome, exact: true });
const campo = (nome: string) => page.getByLabel(nome, { exact: true });
const botao = (nome: string) => page.getByRole('button', { name: nome, exact: true });
const dialogo = () => page.getByRole('dialog');
const pronto = () => page.locator('main[data-pronto]').waitFor();

async function abrir(caminho: string) {
  await page.goto(new URL(caminho, origem).toString());
  await pronto();
}

async function entrarNaTela(quem: Pessoa) {
  await campo('E-mail').fill(quem.email);
  await campo('Senha').fill(quem.senha);
  await campo('Senha').press('Enter');
}

async function entrarComo(quem: Pessoa, destino: string) {
  await page.context().clearCookies();
  await abrir(`/entrar?redirecionar=${encodeURIComponent(destino)}`);
  await entrarNaTela(quem);
  await page.waitForURL(new URL(destino, origem).toString());
  await pronto();
}

async function escolher(rotulo: string, opcao: string) {
  await page.getByRole('combobox', { name: rotulo }).click();
  await page.getByRole('option', { name: opcao, exact: true }).click();
}

const capturar = (arquivo: string) =>
  page.screenshot({ path: join(capturas, arquivo), fullPage: true, animations: 'disabled' });

/** Axe (WCAG 2.2 AA, com contraste), sem rolagem lateral em 375 px, e captura nas duas larguras. */
async function conferir(nome: string) {
  await page.evaluate(() => document.fonts.ready);
  const analisar = async (largura: string) => {
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      violations.map((v) => `${nome} ${largura}: ${v.id} (${v.nodes.map((n) => n.target).join()})`),
    ).toEqual([]);
  };
  await analisar('1280');
  await capturar(`${nome}.png`);
  await page.setViewportSize({ width: 375, height: 740 });
  const sobra = await page.evaluate(() =>
    Math.max(
      ...[document.documentElement, ...document.querySelectorAll('[role="dialog"] *')]
        .filter((e) => e === document.documentElement || e.className === 'ui-surface-body')
        .map((e) => e.scrollWidth - e.clientWidth),
    ),
  );
  expect(sobra, `${nome}: rolagem horizontal em 375 px`).toBeLessThanOrEqual(0);
  await analisar('375');
  await capturar(`${nome}--375.png`);
  await page.setViewportSize({ width: 1280, height: 800 });
}

const tokenAtual = async (email: string) =>
  (
    await database.db
      .select()
      .from(invitation)
      .where(eq(invitation.email, email))
      .orderBy(desc(invitation.criadoEm))
  )[0]!.token!;

describe('equipe e convite', () => {
  let token: string;

  it('o dono convida por e-mail', async () => {
    await entrarComo(dona, '/equipe');
    await titulo('Equipe').waitFor();
    await page.getByText('Assentos cobrados: 2 · Em uso: 1').waitFor();
    await conferir('01-equipe');

    await botao('Convidar').click();
    await dialogo().getByRole('button', { name: 'Enviar convite' }).click();
    await dialogo().getByText('E-mail inválido').waitFor();
    await conferir('02-convidar-erro');
    await campo('E-mail').fill(bia.email);
    await dialogo().getByRole('button', { name: 'Enviar convite' }).click();
    await page.getByRole('status').getByText(`Convite enviado para ${bia.email}`).waitFor();
    await dialogo().waitFor({ state: 'detached' });
    await page.getByText(/^Vence em /).waitFor();
    await conferir('03-convite-enviado');
    token = await tokenAtual(bia.email);
  });

  it('o convidado entra pelo link, informa o CRECI e aceita', async () => {
    await page.context().clearCookies();
    await abrir(`/convite/${token}`);
    await titulo('Convite de Toledo Imóveis').waitFor();
    await page.getByText('Para b***@exemplo.test').waitFor();
    await conferir('04-convite-sem-sessao');

    await page.getByRole('link', { name: 'Entrar', exact: true }).click();
    await titulo('Entrar').waitFor();
    await entrarNaTela(bia);
    await titulo('Convite de Toledo Imóveis').waitFor();
    await pronto();
    await botao('Aceitar convite').click();
    await page.getByText('CRECI inválido: use só números').waitFor();
    await conferir('05-convite-aceite-erros');
    await campo('CRECI-F').fill('24680');
    await escolher('UF', 'SP');
    await conferir('06-convite-aceite');
    await botao('Aceitar convite').click();
    await page.locator('main[data-ok="painel"]').waitFor();
    await titulo('Toledo Imóveis').waitFor();

    // Corretor não gerencia a equipe; o link não vale de novo.
    await abrir('/equipe');
    await titulo('Só administradores gerenciam a equipe').waitFor();
    await conferir('07-equipe-sem-permissao');
    await abrir(`/convite/${token}`);
    await titulo('Convite inválido ou já usado').waitFor();
    await conferir('08-convite-usado');
  });

  it('o dono remove escolhendo quem fica com os imóveis', async () => {
    await database.db
      .insert(listing)
      .values(
        ['A1', 'A2'].map((codigo) => ({ orgId: imobiliaria, responsavelId: bia.userId, codigo })),
      );
    await entrarComo(dona, '/equipe');
    await page.getByText('Assentos cobrados: 2 · Em uso: 2').waitFor();
    await conferir('09-equipe-com-corretora');
    await botao(`Remover ${NOME_LONGO}`).click();
    await dialogo().getByRole('button', { name: 'Remover', exact: true }).click();
    await dialogo().getByText('Escolha quem fica com os imóveis').waitFor();
    await escolher('Quem fica com os imóveis', 'Marina Toledo');
    await conferir('10-remover');
    await dialogo().getByRole('button', { name: 'Remover', exact: true }).click();
    await page
      .getByRole('status')
      .getByText(`${NOME_LONGO} saiu da equipe. Imóveis reatribuídos: 2`)
      .waitFor();
    await page.getByText('Assentos cobrados: 2 · Em uso: 1').waitFor();
    await conferir('11-removida');
    const imoveis = await database.db.select().from(listing);
    expect(imoveis.map((i) => i.responsavelId)).toEqual([dona.userId, dona.userId]);
  });

  it('convite de outra conta, vencido e conta autônoma', async () => {
    await botao('Convidar').click();
    await campo('E-mail').fill(bia.email);
    await dialogo().getByRole('button', { name: 'Enviar convite' }).click();
    await dialogo().waitFor({ state: 'detached' });
    const novo = await tokenAtual(bia.email);
    await abrir(`/convite/${novo}`);
    await page.getByText('Entre com o e-mail que recebeu o convite.').waitFor();
    await conferir('12-convite-outra-conta');

    await database.db
      .update(invitation)
      .set({ expiraEm: new Date(Date.now() - 1000) })
      .where(eq(invitation.token, novo));
    await abrir(`/convite/${novo}`);
    await titulo('Convite vencido').waitFor();
    await conferir('13-convite-vencido');
    await abrir('/equipe');
    await page.getByText('Vencido', { exact: true }).waitFor();
    await botao(`Reenviar: ${bia.email}`).click();
    await page.getByText(/^Vence em /).waitFor();

    await entrarComo(solo, '/equipe');
    await titulo('A equipe é para imobiliárias').waitFor();
    await conferir('14-equipe-autonomo');
  });

  it('sem erros de página nem pedidos a outros domínios', () => {
    expect(problemas).toEqual([]);
  });
});
