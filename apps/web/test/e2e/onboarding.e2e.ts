// Fluxo 7.3 no Chromium, sobre o app construído: cadastro → e-mail → organização → onboarding →
// "em validação" → recusa → correção → aprovação (a decisão da E16-01, com o login `admin`). A
// vitrine pública é conferida pela leitura do banco: a tela dela é do E07. Cada estado passa pelo
// axe e é capturado em 1280 e 375 px. Capturas: `CAPTURAS=<pasta>`.
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';

import { AxeBuilder } from '@axe-core/playwright';
import {
  auditLog,
  consent,
  featureFlag,
  listing,
  listingPublic,
  organization,
  rateLimit,
  user,
  withPublicHost,
} from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import type { FnInput, QueueMessage } from '@imobiliary/shared/contracts';
import { formatDate } from '@imobiliary/shared/format';
import { eq } from 'drizzle-orm';
import { chromium, type Browser, type Page } from 'playwright';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { Email } from '../../src/server/auth/email';
import { decidirCreci } from '../../src/server/org/creci';

vi.spyOn(console, 'info').mockImplementation(() => undefined);

const raiz = resolve(import.meta.dirname, '../..');
const capturas = resolve(process.env.CAPTURAS ?? join(raiz, 'test-results/onboarding'));
const CELULAR = { width: 375, height: 740 };
const DESKTOP = { width: 1280, height: 800 };

const caixa: Email[] = [];
const problemas: string[] = [];
const avisos: QueueMessage[] = [];
const senha = randomBytes(18).toString('base64url');
const email = 'marina@exemplo.test';

let database: TestDatabase;
let logins: Awaited<ReturnType<typeof connectAs>>[] = [];
let loginApp: Awaited<ReturnType<typeof connectAs>>;
let loginAdmin: Awaited<ReturnType<typeof connectAs>>;
let correio: Server;
let browser: Browser;
let page: Page;
let origem: string;
let orgId: string;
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
  // Um endereço já tomado, para a conferência.
  await database.db
    .insert(organization)
    .values({ id: 'org-alfa', nome: 'Alfa', slug: 'alfa-imoveis' });
  await database.db.insert(user).values({
    id: 'admin-teste',
    nome: 'Admin',
    email: 'admin@exemplo.test',
    adminPlataforma: true,
  });
  logins = await Promise.all(
    (['app', 'auth', 'admin'] as const).map((papel) => connectAs(database.url, papel)),
  );
  const [app, auth, admin] = logins;
  loginApp = app!;
  loginAdmin = admin!;
  process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE = app!.url;
  process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_AUTH = auth!.url;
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
  const contexto = await browser.newContext({ viewport: DESKTOP, locale: 'pt-BR' });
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
  await server.close().catch(() => undefined);
  correio?.close();
  await Promise.all(logins.map((l) => l.close()));
  await database?.drop();
});

const titulo = (nome: string) => page.getByRole('heading', { level: 1, name: nome, exact: true });
const campo = (nome: string) => page.getByLabel(nome, { exact: true });
const botao = (nome: string) => page.getByRole('button', { name: nome, exact: true });
const elo = (nome: string) => page.getByRole('link', { name: nome, exact: true });
const caixaDe = (inicio: string) => page.getByRole('checkbox', { name: new RegExp(`^${inicio}`) });
const pronto = () => page.locator('main[data-pronto]').waitFor();

async function ir(caminho: string) {
  await page.goto(new URL(caminho, origem).toString());
  await pronto();
}

async function conferirNaLargura(nome: string) {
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
  await page.screenshot({ path: join(capturas, `${nome}.png`), fullPage: true });
}

/** Espera o título e confere em 1280 e em 375 px. */
async function conferir(nome: string, cabeca?: string) {
  if (cabeca) await titulo(cabeca).waitFor();
  await pronto();
  await conferirNaLargura(nome);
  await page.setViewportSize(CELULAR);
  await conferirNaLargura(`${nome}--375`);
  await page.setViewportSize(DESKTOP);
}

const conta = async () =>
  (await database.db.select().from(organization).where(eq(organization.id, orgId)))[0]!;

/** O que um visitante vê na vitrine. */
const naVitrine = () =>
  withPublicHost(loginApp.db, 'marina-abc.imobiliary.com.br', (tx) =>
    tx.select({ codigo: listingPublic.codigo }).from(listingPublic),
  );

const decidir = (decisao: FnInput<'admin.creciDecide'>) =>
  decidirCreci(
    { db: loginAdmin.db, publicar: (m) => Promise.resolve(avisos.push(m)) },
    { adminId: 'admin-teste' },
    decisao,
  );

describe('fluxo 7.3', () => {
  it('cadastro → verificação → organização', async () => {
    await ir('/cadastro');
    await campo('Nome').fill('Marina Toledo');
    await campo('E-mail').fill(email);
    await campo('Senha').fill(senha);
    await botao('Criar conta').click();
    await expect.poll(() => caixa.length).toBeGreaterThan(0);
    await page.goto(caixa.findLast((e) => e.assunto === 'Confirme seu e-mail')!.link);
    await elo('Entrar').click();
    await titulo('Entrar').waitFor();
    await pronto();
    await campo('E-mail').fill(email);
    await campo('Senha').fill(senha);
    await campo('Senha').press('Enter');

    await titulo('Sua organização').waitFor();
    await campo('CRECI').fill('12345');
    await page.getByRole('combobox', { name: 'UF' }).click();
    await page.getByRole('option', { name: 'SP', exact: true }).click();
    await botao('Continuar').click();
    await titulo('Seus dados').waitFor();
    [{ id: orgId }] = (await database.db
      .select({ id: organization.id })
      .from(organization)
      .where(eq(organization.slug, 'marina-toledo'))) as [{ id: string }];
  });

  it('passo 1: WhatsApp, aviso e aceites, nada pré-marcado', async () => {
    await pronto();
    for (const caixaDeAceite of await page.getByRole('checkbox').all()) {
      expect(await caixaDeAceite.getAttribute('aria-checked')).toBe('false');
    }
    expect(await page.getByRole('progressbar', { name: 'Passo 1 de 4' }).count()).toBe(1);
    await conferir('01-dados', 'Seus dados');
    await botao('Continuar').click();
    await page.getByText('Telefone inválido').waitFor();
    await campo('WhatsApp').fill('(11) 91234-5678');
    await botao('Continuar').click();
    await page.getByText('Marque para continuar').first().waitFor();
    expect(await page.getByText('Marque para continuar').count()).toBe(2);
    await conferir('02-dados-erros', 'Seus dados');

    await caixaDe('Quero receber no meu WhatsApp').click();
    await caixaDe('Li e aceito os Termos').click();
    await caixaDe('Aceito o Contrato de operador').click();
    await botao('Continuar').click();
    await titulo('CRECI').waitFor();
    const aceites = await database.db.select().from(consent);
    expect(aceites.map((c) => c.finalidade).sort()).toEqual(['aviso_whatsapp', 'dpa', 'termos']);
    const [pessoa] = await database.db.select().from(user).where(eq(user.email, email));
    expect(pessoa).toMatchObject({ telefone: '11912345678', avisoWhatsappOptin: true });
  });

  it('passo 2: CRECI conferido, com o F da conta autônoma', async () => {
    await pronto();
    expect(await campo('CRECI-F').inputValue()).toBe('12345');
    await conferir('03-creci', 'CRECI');
    await botao('Continuar').click();
    await titulo('Endereço da vitrine').waitFor();
  });

  it('passo 3: endereço conferido enquanto se digita', async () => {
    await pronto();
    const endereco = campo('Endereço da vitrine');
    const situacao = (texto: string) => page.getByRole('status').filter({ hasText: texto });
    expect(await endereco.inputValue()).toBe('marina-toledo');

    await endereco.fill('painel');
    await situacao('Endereço reservado').waitFor();
    expect(await botao('Continuar').isDisabled()).toBe(true);
    await endereco.fill('alfa-imoveis');
    await situacao('Endereço em uso').waitFor();
    expect(await botao('Continuar').isDisabled()).toBe(true);
    await conferir('04-endereco-em-uso', 'Endereço da vitrine');
    await botao('Usar alfa-imoveis-2').waitFor();
    await endereco.fill('a_');
    await page.getByText('Use pelo menos 3 caracteres').waitFor();

    await endereco.fill('Marina ABC');
    expect(await endereco.inputValue()).toBe('marina-abc');
    await situacao('Disponível').waitFor();
    await conferir('05-endereco-disponivel', 'Endereço da vitrine');
    await botao('Continuar').click();
    await titulo('Primeiro imóvel').waitFor();
    expect((await conta()).slug).toBe('marina-abc');
  });

  it('passo 4: a importação só aparece com a feature_flag; sair conclui em validação', async () => {
    await pronto();
    expect(await botao('Importar carteira').count()).toBe(0);
    await conferir('06-primeiro-imovel', 'Primeiro imóvel');
    await database.db.insert(featureFlag).values({ chave: 'importacao', valor: true });
    // Recarregar não perde o passo.
    await page.reload();
    await pronto();
    await botao('Importar carteira').waitFor();
    await conferir('07-com-importacao', 'Primeiro imóvel');

    await botao('Fazer depois').click();
    await titulo('CRECI em validação').waitFor();
    await page.getByText('marina-abc.imobiliary.com.br').waitFor();
    await page.getByText('Ainda não está pública').waitFor();
    await conferir('08-em-validacao', 'CRECI em validação');
    // Boas-vindas aceitas pela fila local (a marca só é gravada depois da publicação).
    const marcas = await database.db.select().from(auditLog).where(eq(auditLog.orgId, orgId));
    expect(marcas.map((m) => m.acao)).toEqual(
      expect.arrayContaining(['onboarding.concluido', 'onboarding.boas_vindas']),
    );
  });

  it('em validação, um anúncio publicado não aparece para o visitante', async () => {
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

    await elo('Ir para o painel').click();
    await page.locator('main[data-ok="painel"][data-pronto]').waitFor();
    await elo('CRECI em validação').waitFor();
    await conferir('09-inicio-em-validacao', 'Marina Toledo');
    await elo('CRECI em validação').click();
    await titulo('CRECI em validação').waitFor();
  });

  it('recusado: mostra o motivo e corrigir volta para a fila', async () => {
    await decidir({ orgId, decisao: 'recusado', motivo: 'Número não encontrado no CRECI-SP' });
    await ir('/painel');
    await elo('CRECI recusado').click();
    await page.getByText('Número não encontrado no CRECI-SP').waitFor();
    await conferir('10-recusado', 'CRECI recusado');
    await elo('Corrigir CRECI').click();
    await page.getByText('Recusado: Número não encontrado no CRECI-SP').waitFor();
    await conferir('11-corrigir', 'CRECI');
    await campo('CRECI-F').fill('54321');
    await botao('Continuar').click();
    await titulo('CRECI em validação').waitFor();
    expect((await conta()).creciNumero).toBe('54321');
    expect(await naVitrine()).toEqual([]);
  });

  it('aprovado: vitrine liberada e teste de 14 dias', async () => {
    await decidir({ orgId, decisao: 'aprovado' });
    const { testeTerminaEm, statusConta } = await conta();
    expect(statusConta).toBe('teste');
    expect(avisos.map((a) => a.tipo === 'notify.send' && a.dados.aviso.modelo)).toEqual([
      'creci_recusado',
      'creci_aprovado',
    ]);
    expect(await naVitrine()).toEqual([{ codigo: 'PRIMEIRO' }]);

    await ir('/onboarding');
    await page.getByText(`Teste grátis até ${formatDate(testeTerminaEm!)}`).waitFor();
    await conferir('12-liberada', 'Vitrine liberada');
    await elo('Ir para o painel').click();
    await page.locator('main[data-ok="painel"][data-pronto]').waitFor();
    expect(await page.getByRole('link', { name: /^CRECI/ }).count()).toBe(0);

    await ir('/onboarding?passo=creci');
    await page.getByText('Trocar o CRECI tira a vitrine do ar até a nova validação').waitFor();
    await conferir('13-creci-aprovado', 'CRECI');
  });

  it('sem erros de página nem pedidos a outros domínios', () => {
    expect(problemas).toEqual([]);
  });
});
