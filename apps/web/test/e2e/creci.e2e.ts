// E16-01, do cadastro à aprovação, no Chromium e sobre o app construído: o corretor se cadastra e
// espera; o administrador (criado por comando) é obrigado a ativar as duas etapas, vê a fila,
// recusa e depois aprova; o CRECI trocado durante a análise não é decidido. As telas do admin
// passam pelo axe e são capturadas em 1280 e 375 px. Capturas: `CAPTURAS=<pasta>`.
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';

import { AxeBuilder } from '@axe-core/playwright';
import {
  auditLog,
  creciReview,
  listing,
  listingPublic,
  organization,
  rateLimit,
  user,
  withPublicHost,
} from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { formatDate } from '@imobiliary/shared/format';
import { and, eq } from 'drizzle-orm';
import { chromium, type Browser, type Page } from 'playwright';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { BUSCA_DO_CRECI } from '../../src/server/admin/busca-creci';
import { criarAdmin } from '../../src/server/admin/criar-admin';
import type { Email } from '../../src/server/auth/email';
import { codigoTotp } from '../totp';

vi.spyOn(console, 'info').mockImplementation(() => undefined);

const raiz = resolve(import.meta.dirname, '../..');
const capturas = resolve(process.env.CAPTURAS ?? join(raiz, 'test-results/creci'));
const CELULAR = { width: 375, height: 740 };
const DESKTOP = { width: 1280, height: 800 };

const caixa: Email[] = [];
const problemas: string[] = [];
// Geradas na hora: não há credencial no repositório.
const senha = randomBytes(18).toString('base64url');
const senhaDoAdmin = randomBytes(18).toString('base64url');
const email = 'marina@exemplo.test';
const emailDoAdmin = 'fundador@exemplo.test';

let database: TestDatabase;
let logins: Awaited<ReturnType<typeof connectAs>>[] = [];
let correio: Server;
let browser: Browser;
let corretor: Page;
let admin: Page;
let origem: string;
let orgId: string;
const server = createTestHarness();

async function novaPagina() {
  const contexto = await browser.newContext({ viewport: DESKTOP, locale: 'pt-BR' });
  const page = await contexto.newPage();
  // Banco remoto e máquina compartilhada.
  page.setDefaultTimeout(60_000);
  page.on('pageerror', (erro) => problemas.push(`erro de página: ${erro.message}`));
  page.on('request', (pedido) => {
    const url = pedido.url();
    if (![origem, 'data:'].some((de) => url.startsWith(de))) problemas.push(`externo: ${url}`);
  });
  return page;
}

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
  await criarAdmin(database.db, {
    email: emailDoAdmin,
    nome: 'Fundador Teste',
    senha: senhaDoAdmin,
  });
  logins = await Promise.all(
    (['app', 'auth', 'admin'] as const).map((papel) => connectAs(database.url, papel)),
  );
  const [app, auth, daPlataforma] = logins;
  const hyperdrive = 'CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE';
  process.env[hyperdrive] = app!.url;
  process.env[`${hyperdrive}_AUTH`] = auth!.url;
  process.env[`${hyperdrive}_ADMIN`] = daPlataforma!.url;
  await server.update({
    root: raiz,
    workers: [
      {
        configPath: 'dist/server/wrangler.json',
        vars: {
          AUTH_MODO: 'local',
          BETTER_AUTH_SECRET: randomBytes(32).toString('base64url'),
          IP_HASH_SALT: randomBytes(32).toString('base64url'),
          EMAIL_CAPTURA_URL: `http://127.0.0.1:${(correio.address() as AddressInfo).port}/`,
        },
      },
    ],
  });
  origem = (await server.listen()).url.origin;
  await database.db.delete(rateLimit);

  browser = await chromium.launch().catch(() => chromium.launch({ channel: 'msedge' }));
  corretor = await novaPagina();
  admin = await novaPagina();
});

afterAll(async () => {
  await browser?.close();
  await server.close().catch(() => undefined);
  correio?.close();
  await Promise.all(logins.map((l) => l.close()));
  await database?.drop();
});

const titulo = (page: Page, nome: string) =>
  page.getByRole('heading', { level: 1, name: nome, exact: true });
const campo = (page: Page, nome: string) => page.getByLabel(nome, { exact: true });
const botao = (page: Page, nome: string) => page.getByRole('button', { name: nome, exact: true });
const elo = (page: Page, nome: string) => page.getByRole('link', { name: nome, exact: true });
const pronto = (page: Page) => page.locator('main[data-pronto]').waitFor();
const janela = (nome: string) => admin.getByRole('dialog', { name: nome });
const situacao = (texto: string) => admin.getByRole('status').filter({ hasText: texto });

async function ir(page: Page, caminho: string) {
  await page.goto(new URL(caminho, origem).toString());
  await pronto(page);
}

async function entrar(page: Page, quem: string, segredo: string) {
  await titulo(page, 'Entrar').waitFor();
  await pronto(page);
  await campo(page, 'E-mail').fill(quem);
  await campo(page, 'Senha').fill(segredo);
  await campo(page, 'Senha').press('Enter');
}

async function conferirNaLargura(nome: string) {
  await admin.evaluate(() => document.fonts.ready);
  // As animações de abertura mudariam o contraste medido.
  await admin.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const { violations } = await new AxeBuilder({ page: admin })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map((v) => `${nome}: ${v.id} (${v.nodes.map((n) => n.target.join(' ')).join()})`),
  ).toEqual([]);
  const sobra = await admin.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sobra, `${nome}: rolagem horizontal`).toBeLessThanOrEqual(0);
  await admin.screenshot({ path: join(capturas, `${nome}.png`) });
}

/** Confere a tela do admin em 1280 e em 375 px. */
async function conferir(nome: string) {
  await conferirNaLargura(nome);
  await admin.setViewportSize(CELULAR);
  await conferirNaLargura(`${nome}--375`);
  await admin.setViewportSize(DESKTOP);
}

const conta = async () =>
  (await database.db.select().from(organization).where(eq(organization.id, orgId)))[0]!;

const revisoes = () => database.db.select().from(creciReview).where(eq(creciReview.orgId, orgId));

/** O que um visitante vê na vitrine. */
const naVitrine = () =>
  withPublicHost(logins[0]!.db, 'marina-toledo.imobiliary.com.br', (tx) =>
    tx.select({ codigo: listingPublic.codigo }).from(listingPublic),
  );

async function trocarCreci(numero: string) {
  await ir(corretor, '/onboarding?passo=creci');
  await campo(corretor, 'CRECI-F').fill(numero);
  await botao(corretor, 'Continuar').click();
  await titulo(corretor, 'CRECI em validação').waitFor();
}

describe('do cadastro à aprovação', () => {
  it('o corretor se cadastra e fica em validação', async () => {
    await ir(corretor, '/cadastro');
    await campo(corretor, 'Nome').fill('Marina Toledo');
    await campo(corretor, 'E-mail').fill(email);
    await campo(corretor, 'Senha').fill(senha);
    await botao(corretor, 'Criar conta').click();
    await expect.poll(() => caixa.length, { timeout: 30_000 }).toBeGreaterThan(0);
    await corretor.goto(caixa.findLast((e) => e.assunto === 'Confirme seu e-mail')!.link);
    await elo(corretor, 'Entrar').click();
    await entrar(corretor, email, senha);

    await titulo(corretor, 'Sua organização').waitFor();
    await campo(corretor, 'CRECI').fill('12345');
    await corretor.getByRole('combobox', { name: 'UF' }).click();
    await corretor.getByRole('option', { name: 'SP', exact: true }).click();
    await botao(corretor, 'Continuar').click();

    await titulo(corretor, 'Seus dados').waitFor();
    await pronto(corretor);
    await campo(corretor, 'WhatsApp').fill('(11) 91234-5678');
    for (const aceite of ['Li e aceito os Termos', 'Aceito o Contrato de operador']) {
      await corretor.getByRole('checkbox', { name: new RegExp(`^${aceite}`) }).click();
    }
    await botao(corretor, 'Continuar').click();
    await titulo(corretor, 'CRECI').waitFor();
    await botao(corretor, 'Continuar').click();
    await titulo(corretor, 'Endereço da vitrine').waitFor();
    await pronto(corretor);
    await botao(corretor, 'Continuar').click();
    await titulo(corretor, 'Primeiro imóvel').waitFor();
    await botao(corretor, 'Fazer depois').click();
    await titulo(corretor, 'CRECI em validação').waitFor();

    [{ id: orgId }] = (await database.db
      .select({ id: organization.id })
      .from(organization)
      .where(eq(organization.slug, 'marina-toledo'))) as [{ id: string }];
    const [pessoa] = await database.db.select().from(user).where(eq(user.email, email));
    await database.db.insert(listing).values({
      orgId,
      responsavelId: pessoa!.id,
      codigo: 'PRIMEIRO',
      slug: 'primeiro',
      status: 'publicado',
      publicadoEm: new Date(),
      geom: { lat: -23.66, lon: -46.53 },
      nivelLocalizacao: 'exata',
    });
    expect(await naVitrine()).toEqual([]);

    // Quem não é administrador não tem essa área.
    await corretor.goto(new URL('/admin', origem).toString());
    await corretor.getByText('Página não encontrada').waitFor();
  });

  it('o administrador ativa as duas etapas no primeiro acesso, antes de ver a fila', async () => {
    await admin.goto(new URL('/admin', origem).toString());
    await entrar(admin, emailDoAdmin, senhaDoAdmin);
    await titulo(admin, 'Verificação em duas etapas').waitFor();
    // Insistir no admin devolve à ativação.
    await ir(admin, '/admin');
    expect(new URL(admin.url()).pathname).toBe('/entrar/duas-etapas');
    await campo(admin, 'Senha').fill(senhaDoAdmin);
    await botao(admin, 'Ativar').click();
    const chave = (await admin.getByTestId('chave-totp').textContent())!;
    await campo(admin, 'Código de 6 números').fill(codigoTotp(chave));
    await botao(admin, 'Confirmar').click();
    await titulo(admin, 'Guarde os códigos reserva').waitFor();
  });

  it('a fila mostra o que foi informado e o link da busca pública da UF', async () => {
    await ir(admin, '/admin');
    await titulo(admin, 'Fila do CRECI').waitFor();
    await admin.getByRole('heading', { level: 2, name: 'Marina Toledo' }).waitFor();
    await admin.getByText('CRECI-SP 12345-F').waitFor();
    await admin.getByText('1 na fila').waitFor();
    const busca = elo(admin, 'Buscar no CRECI-SP (abre em nova aba)');
    expect(await busca.getAttribute('href')).toBe(BUSCA_DO_CRECI.SP);
    expect(await busca.getAttribute('target')).toBe('_blank');
    expect(await busca.getAttribute('rel')).toBe('noopener noreferrer');
    expect(await admin.getByText('Atrasado', { exact: true }).count()).toBe(0);
    await conferir('01-fila');
  });

  it('CRECI trocado durante a análise não é aprovado', async () => {
    await botao(admin, 'Aprovar').click();
    await janela('Aprovar CRECI').getByText('CRECI-SP 12345-F').waitFor();
    await conferir('02-aprovar');
    await trocarCreci('54321');

    await janela('Aprovar CRECI').getByRole('button', { name: 'Aprovar', exact: true }).click();
    await situacao('O CRECI mudou. Confira de novo').waitFor();
    await admin.getByText('CRECI-SP 54321-F').waitFor();
    expect(await admin.getByRole('dialog').count()).toBe(0);
    expect(await revisoes()).toEqual([]);
    expect((await conta()).creciValidadoEm).toBeNull();
    await conferir('03-creci-mudou');
  });

  it('item com mais de 1 dia útil aparece como atrasado', async () => {
    await database.db
      .update(auditLog)
      .set({ criadoEm: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000) })
      .where(and(eq(auditLog.orgId, orgId), eq(auditLog.acao, 'org.creci_enviado')));
    await ir(admin, '/admin');
    await admin.getByText('Atrasado', { exact: true }).waitFor();
    await admin.getByRole('alert').getByText('mais de 1 dia útil').waitFor();
    await conferir('04-atrasado');
  });

  it('recusa pede o motivo, que chega ao corretor', async () => {
    await botao(admin, 'Recusar').click();
    const recusar = janela('Recusar CRECI').getByRole('button', { name: 'Recusar', exact: true });
    await recusar.click();
    await janela('Recusar CRECI').getByText('Escreva o motivo').waitFor();
    await conferir('05-sem-motivo');
    await campo(admin, 'Motivo').fill('Número não encontrado no CRECI-SP');
    await recusar.click();
    await situacao('Marina Toledo: CRECI recusado').waitFor();
    await admin.getByRole('heading', { name: 'Fila vazia' }).waitFor();
    await conferir('06-fila-vazia');

    await ir(corretor, '/painel');
    await elo(corretor, 'CRECI recusado').click();
    await corretor.getByText('Número não encontrado no CRECI-SP').waitFor();
  });

  it('corrigido, volta à fila; aprovado, libera a vitrine e começa o teste', async () => {
    await trocarCreci('12345');
    await botao(admin, 'Atualizar').click();
    await admin.getByText('CRECI-SP 12345-F').waitFor();
    await botao(admin, 'Aprovar').click();
    await janela('Aprovar CRECI').getByRole('button', { name: 'Aprovar', exact: true }).click();
    await situacao('Marina Toledo: CRECI aprovado').waitFor();
    await admin.getByRole('heading', { name: 'Fila vazia' }).waitFor();
    await conferir('07-aprovado');

    const { statusConta, testeTerminaEm } = await conta();
    expect(statusConta).toBe('teste');
    expect(await naVitrine()).toEqual([{ codigo: 'PRIMEIRO' }]);
    await ir(corretor, '/onboarding');
    await titulo(corretor, 'Vitrine liberada').waitFor();
    await corretor.getByText(`Teste grátis até ${formatDate(testeTerminaEm!)}`).waitFor();

    expect((await revisoes()).map((r) => r.decisao).sort()).toEqual(['aprovado', 'recusado']);
    const registro = await database.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.orgId, orgId), eq(auditLog.acao, 'admin.creci.decidir')));
    expect(registro).toHaveLength(2);
    for (const linha of registro) expect(linha.ipHash ?? 'sem ip').not.toContain('127.0.0.1');
  });

  it('sem erros de página nem pedidos a outros domínios', () => {
    expect(problemas).toEqual([]);
  });
});
