// Fluxos de entrada no Chromium: cadastro → verificação → login → recuperar senha, bloqueio,
// link por e-mail e 2FA do admin. Cada estado passa pelo axe e é capturado em 1280 e 375 px.
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';

import { AxeBuilder } from '@axe-core/playwright';
import { rateLimit, user } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { eq } from 'drizzle-orm';
import { chromium, type Browser, type Page } from 'playwright';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { Email } from '../../src/server/auth/email';
import { codigoTotp } from '../totp';

const raiz = resolve(import.meta.dirname, '../..');
const capturas = resolve(process.env.CAPTURAS ?? join(raiz, 'test-results/auth'));

const caixa: Email[] = [];
const problemas: string[] = [];
const senha = randomBytes(18).toString('base64url');
const novaSenha = randomBytes(18).toString('base64url');
const email = 'marina@exemplo.test';

let database: TestDatabase;
let login: Awaited<ReturnType<typeof connectAs>>;
let correio: Server;
let browser: Browser;
let page: Page;
let origem: string;
const server = createTestHarness();

beforeAll(async () => {
  mkdirSync(capturas, { recursive: true });
  database = await createTestDatabase();
  correio = createServer((req, res) => {
    let corpo = '';
    req.on('data', (parte: Buffer) => (corpo += parte.toString()));
    req.on('end', () => {
      caixa.push(JSON.parse(corpo) as Email);
      res.end();
    });
  });
  await new Promise<void>((pronto) => correio.listen(0, '127.0.0.1', pronto));
  login = await connectAs(database.url, 'auth');
  process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_AUTH = login.url;
  await server.update({
    root: raiz,
    workers: [
      {
        configPath: 'dist/server/wrangler.json',
        vars: {
          AUTH_MODO: 'local',
          BETTER_AUTH_SECRET: randomBytes(32).toString('base64url'),
          EMAIL_CAPTURA_URL: `http://127.0.0.1:${(correio.address() as AddressInfo).port}/`,
        },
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
    if (!url.startsWith(origem) && !url.startsWith('data:')) problemas.push(`externo: ${url}`);
  });
});

afterAll(async () => {
  await browser?.close();
  await server.close();
  correio?.close();
  await login?.close();
  await database?.drop();
});

// O limite por IP é testado à parte; aqui os fluxos não podem herdar a contagem uns dos outros.
beforeEach(async () => {
  await database.db.delete(rateLimit);
});

const titulo = (nome: string) => page.getByRole('heading', { level: 1, name: nome, exact: true });
const campo = (nome: string) => page.getByLabel(nome, { exact: true });
const botao = (nome: string) => page.getByRole('button', { name: nome, exact: true });
const elo = (nome: string) => page.getByRole('link', { name: nome, exact: true });
const painel = () => page.locator('main[data-ok="painel"]').waitFor();

async function abrir(caminho: string) {
  await page.goto(new URL(caminho, origem).toString());
  await page.locator('main[data-pronto]').waitFor();
}

// Chave, QR e códigos saem cobertos: o repositório é público, mesmo sendo dados de teste.
const capturar = (arquivo: string) =>
  page.screenshot({
    path: join(capturas, arquivo),
    fullPage: true,
    mask: [page.locator('[data-testid="chave-totp"], .auth-qr, .auth-codigos')],
    maskColor: '#d3d3d3',
  });

/** Espera o título, roda o axe (WCAG 2.2 AA, com contraste) e captura nas duas larguras. */
async function conferir(nome: string, cabeca: string) {
  await titulo(cabeca).waitFor();
  await page.locator('main[data-pronto]').waitFor();
  await page.evaluate(() => document.fonts.ready);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map((v) => `${nome}: ${v.id} (${v.nodes.map((n) => n.target.join(' ')).join()})`),
  ).toEqual([]);
  await capturar(`${nome}.png`);
  await page.setViewportSize({ width: 375, height: 740 });
  const sobra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sobra, `${nome}: rolagem horizontal em 375 px`).toBeLessThanOrEqual(0);
  await capturar(`${nome}--375.png`);
  await page.setViewportSize({ width: 1280, height: 800 });
}

/** O link do último e-mail com esse assunto. */
async function linkDoEmail(assunto: string) {
  await expect.poll(() => caixa.some((e) => e.assunto === assunto)).toBe(true);
  return caixa.findLast((e) => e.assunto === assunto)!.link;
}

async function entrar(comSenha: string) {
  await campo('E-mail').fill(email);
  await campo('Senha').fill(comSenha);
  await campo('Senha').press('Enter');
}

describe('telas de entrada', () => {
  it('cadastro → verificação → login', async () => {
    await abrir('/cadastro');
    await conferir('01-cadastro', 'Criar conta');
    await botao('Criar conta').click();
    await page.getByText('Digite o nome').waitFor();
    await conferir('02-cadastro-erros', 'Criar conta');

    await campo('Nome').fill('Marina Toledo de Albuquerque Vasconcelos');
    await campo('E-mail').fill(email);
    await campo('Senha').fill(senha);
    await botao('Criar conta').click();
    await conferir('03-confira-seu-email', 'Confira seu e-mail');
    const confirmacao = await linkDoEmail('Confirme seu e-mail');

    await abrir('/entrar');
    await conferir('04-entrar', 'Entrar');
    await entrar(senha);
    await titulo('Confira seu e-mail').waitFor();

    await page.goto(confirmacao);
    await conferir('05-email-confirmado', 'E-mail confirmado');
    await elo('Entrar').click();
    await titulo('Entrar').waitFor();
    await entrar(senha);
    await painel();
    const cookies = await page.context().cookies();
    const sessao = cookies.find((c) => c.name === 'imobiliary.session_token')!;
    expect(sessao).toMatchObject({ httpOnly: true, sameSite: 'Lax' });
    expect(sessao.expires).toBeGreaterThan(Date.now() / 1000);
  });

  it('recuperar senha', async () => {
    await page.context().clearCookies();
    await abrir('/entrar');
    await elo('Esqueci a senha').click();
    await conferir('06-recuperar-senha', 'Recuperar senha');
    await campo('E-mail').fill(email);
    await botao('Enviar link').click();
    await conferir('07-link-enviado', 'Confira seu e-mail');
    const link = await linkDoEmail('Crie uma nova senha');

    await page.goto(link);
    await conferir('08-nova-senha', 'Nova senha');
    await campo('Nova senha').fill(novaSenha);
    await campo('Repita a senha').fill(`${novaSenha}x`);
    await botao('Salvar senha').click();
    await page.getByText('As senhas não são iguais').waitFor();
    await campo('Repita a senha').fill(novaSenha);
    await botao('Salvar senha').click();
    await conferir('09-senha-alterada', 'Senha alterada');

    await page.goto(link);
    await conferir('10-link-vencido', 'Link inválido ou vencido');

    await abrir('/entrar');
    await entrar(senha);
    await page.getByRole('alert').getByText('E-mail ou senha incorretos').waitFor();
    await entrar(novaSenha);
    await painel();
  });

  it('link por e-mail', async () => {
    await page.context().clearCookies();
    await abrir('/entrar?redirecionar=/imoveis');
    await campo('E-mail').fill(email);
    await botao('Receber link por e-mail').click();
    await titulo('Confira seu e-mail').waitFor();
    const link = await linkDoEmail('Entre na conta');
    await page.goto(link);
    await page.locator('main[data-ok="painel/imoveis"]').waitFor();

    await page.context().clearCookies();
    await page.goto(link);
    await page.getByRole('alert').getByText('Link inválido ou vencido').waitFor();
    await conferir('11-entrar-link-vencido', 'Entrar');
  });

  it('avisa quando o celular fica sem rede', async () => {
    await abrir('/entrar');
    await page.context().setOffline(true);
    await page.getByText('Sem conexão', { exact: true }).waitFor();
    await entrar(senha);
    await page.getByRole('alert').getByText('Sem conexão. Tente de novo').waitFor();
    await conferir('12-sem-conexao', 'Entrar');
    await page.context().setOffline(false);
  });

  it('bloqueio por tentativas', async () => {
    await abrir('/entrar');
    await campo('E-mail').fill('bloqueio@exemplo.test');
    await campo('Senha').fill('senha-errada-x');
    for (let i = 0; i < 6; i++) {
      const resposta = page.waitForResponse((r) => r.url().endsWith('/api/auth/sign-in/email'));
      await botao('Entrar').click();
      expect((await resposta).status()).toBe(i < 5 ? 401 : 429);
    }
    await page.getByRole('alert').getByText('Aguarde 15 minutos').waitFor();
    await conferir('13-conta-bloqueada', 'Entrar');
  });

  it('admin da plataforma é obrigado a ativar a verificação em duas etapas', async () => {
    await database.db.update(user).set({ adminPlataforma: true }).where(eq(user.email, email));
    await page.context().clearCookies();
    await abrir('/entrar');
    await entrar(novaSenha);
    await conferir('14-duas-etapas', 'Verificação em duas etapas');
    expect(page.url()).toContain('/entrar/duas-etapas');
    await campo('Senha').fill(novaSenha);
    await botao('Ativar').click();
    const chave = (await page.getByTestId('chave-totp').textContent())!;
    await conferir('15-duas-etapas-codigo', 'Verificação em duas etapas');
    await campo('Código de 6 números').fill(codigoTotp(chave));
    await botao('Confirmar').click();
    await conferir('16-codigos-reserva', 'Guarde os códigos reserva');
    await elo('Concluir').click();
    await painel();

    await abrir('/entrar/duas-etapas');
    await conferir('17-duas-etapas-ativada', 'Verificação em duas etapas');
    expect(await botao('Desativar').count()).toBe(0);
    await botao('Sair').click();
    await titulo('Entrar').waitFor();

    await abrir('/entrar');
    await entrar(novaSenha);
    await conferir('18-codigo', 'Código de verificação');
    await campo('Código de 6 números').fill(codigoTotp(chave));
    await botao('Confirmar').click();
    await painel();
  });

  it('sem erros de página nem pedidos a outros domínios', () => {
    expect(problemas).toEqual([]);
  });
});
