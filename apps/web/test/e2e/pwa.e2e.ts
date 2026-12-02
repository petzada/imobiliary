// Painel instalável (E09-05) no Chromium, sobre o app construído: instalabilidade, inscrição de
// Web Push, entrega de um aviso, cache sem dados privados, convite e vitrine sem service worker.
// Nenhum serviço externo: o `PushManager` do navegador é trocado por um aparelho com chaves
// geradas aqui, cujo endpoint é um serviço de push falso na própria máquina.
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { AxeBuilder } from '@axe-core/playwright';
import { pushSubscription, rateLimit } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { chromium, devices, type BrowserContext, type Page } from 'playwright';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { gerarVapid } from '../../scripts/gera-vapid.mjs';
import { criarOrganizacao } from '../../src/server/org/contas';
import { vapidDe, webPush, type ChavesVapid } from '../../src/server/notifications/web-push';
import { contaLogada, montarAuth } from '../auth-apoio';
import { conferirVapid, criarAparelho } from '../push-apoio';

vi.spyOn(console, 'info').mockImplementation(() => undefined);

const raiz = resolve(import.meta.dirname, '../..');
const capturas = resolve(process.env.CAPTURAS ?? join(raiz, 'test-results/pwa'));
const aparelho = criarAparelho();
const recebidos: { url: string; headers: IncomingHttpHeaders; corpo: Buffer }[] = [];
const problemas: string[] = [];

let database: TestDatabase;
let loginAuth: Awaited<ReturnType<typeof connectAs>>;
let loginApp: Awaited<ReturnType<typeof connectAs>>;
let servicoDePush: Server;
let baseDoPush: string;
let vapid: ChavesVapid;
let origem: string;
let porta: string;
let perfil: string;
let contexto: BrowserContext;
let page: Page;
let pessoas: Record<'marina' | 'joao', { email: string; senha: string; userId: string }>;
const server = createTestHarness();

/** Troca só a parte que falaria com o serviço de push do fabricante. */
function aparelhoFalso({ chaves, base }: { chaves: Record<string, string>; base: string }) {
  const CHAVE = 'teste.push';
  const montar = (endpoint: string | null) =>
    endpoint && {
      endpoint,
      toJSON: () => ({ endpoint, keys: chaves }),
      unsubscribe: () => {
        localStorage.removeItem(CHAVE);
        return Promise.resolve(true);
      },
    };
  Object.assign(PushManager.prototype, {
    getSubscription: () => Promise.resolve(montar(localStorage.getItem(CHAVE))),
    subscribe: (opcoes: PushSubscriptionOptionsInit) => {
      const n = Number(localStorage.getItem(`${CHAVE}.n`) ?? 0) + 1;
      localStorage.setItem(`${CHAVE}.n`, String(n));
      localStorage.setItem(`${CHAVE}.opcoes`, JSON.stringify(opcoes));
      localStorage.setItem(CHAVE, `${base}/push/${n}`);
      return Promise.resolve(montar(`${base}/push/${n}`));
    },
  });
}

async function abrirNavegador(
  dir: string,
  opcoes: Parameters<typeof chromium.launchPersistentContext>[1],
) {
  // Perfil em disco: no contexto anônimo o Chrome não considera o site instalável. O canal
  // `chromium` é o navegador completo (o enxuto não mostra notificações).
  const base = { ...opcoes, locale: 'pt-BR' };
  const novo = await chromium
    .launchPersistentContext(dir, { ...base, channel: 'chromium' })
    .catch(() => chromium.launchPersistentContext(dir, { ...base, channel: 'msedge' }));
  await novo.grantPermissions(['notifications'], { origin: origem });
  await novo.addInitScript(aparelhoFalso, { chaves: aparelho.chaves, base: baseDoPush });
  const pagina = novo.pages()[0] ?? (await novo.newPage());
  pagina.setDefaultTimeout(30_000);
  pagina.on('pageerror', (erro) => problemas.push(erro.message));
  return { contexto: novo, page: pagina };
}

beforeAll(async () => {
  mkdirSync(capturas, { recursive: true });
  database = await createTestDatabase();
  [loginAuth, loginApp] = await Promise.all([
    connectAs(database.url, 'auth'),
    connectAs(database.url, 'app'),
  ]);

  const segredo = randomBytes(32).toString('base64url');
  const ambiente = montarAuth(loginAuth.db, { segredo });
  const criar = async (email: string, nome: string) => {
    const conta = await contaLogada(ambiente, email, nome);
    await criarOrganizacao(
      { auth: ambiente.auth, authDb: loginAuth.db, headers: conta.nav.headers() },
      { tipo: 'autonomo', nome, creciNumero: '12345', creciUf: 'SP' },
    );
    return conta;
  };
  pessoas = {
    marina: await criar('marina@exemplo.test', 'Marina Toledo'),
    joao: await criar('joao@exemplo.test', 'João Vasconcelos'),
  };

  servicoDePush = createServer((req, res) => {
    const partes: Buffer[] = [];
    req.on('data', (parte: Buffer) => partes.push(parte));
    req.on('end', () => {
      recebidos.push({ url: req.url!, headers: req.headers, corpo: Buffer.concat(partes) });
      res.writeHead(201).end();
    });
  });
  await new Promise<void>((pronto) => servicoDePush.listen(0, '127.0.0.1', pronto));
  baseDoPush = `http://127.0.0.1:${(servicoDePush.address() as AddressInfo).port}`;

  const chaves = await gerarVapid();
  vapid = vapidDe(chaves)!;
  process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE = loginApp.url;
  process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_AUTH = loginAuth.url;
  await server.update({
    root: raiz,
    workers: [
      {
        configPath: 'dist/server/wrangler.json',
        vars: { AUTH_MODO: 'local', BETTER_AUTH_SECRET: segredo, ...chaves },
      },
    ],
  });
  const { url } = await server.listen();
  origem = url.origin;
  porta = url.port;
  await database.db.delete(rateLimit);

  perfil = mkdtempSync(join(tmpdir(), 'imobiliary-pwa-'));
  ({ contexto, page } = await abrirNavegador(perfil, { viewport: { width: 1280, height: 800 } }));
});

afterAll(async () => {
  await contexto?.close();
  await server.close().catch(() => undefined);
  servicoDePush?.close();
  await Promise.all([loginAuth?.close(), loginApp?.close()]);
  await database?.drop();
  if (perfil) rmSync(perfil, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const botao = (nome: string) => page.getByRole('button', { name: nome, exact: true });
const titulo = (nome: string) => page.getByRole('heading', { level: 1, name: nome, exact: true });
const aparelhos = () => database.db.select().from(pushSubscription);
const doNavegador = () => page.evaluate(() => localStorage.getItem('teste.push'));
const workerAtivo = () =>
  page.evaluate(async () => {
    const { active, scope } = await navigator.serviceWorker.ready;
    return { script: active!.scriptURL, escopo: scope };
  });

async function entrar(pessoa: { email: string; senha: string }, destino = '/painel') {
  await page.goto(`${origem}/entrar?redirecionar=${destino}`);
  await page.locator('main[data-pronto]').waitFor();
  await page.getByLabel('E-mail', { exact: true }).fill(pessoa.email);
  await page.getByLabel('Senha', { exact: true }).fill(pessoa.senha);
  await botao('Entrar').click();
  await page.locator('main[data-ok="painel"][data-pronto]').waitFor();
}

async function conferir(nome: string) {
  await page.evaluate(() => document.fonts.ready);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => `${nome}: ${v.id}`)).toEqual([]);
  await page.screenshot({ path: join(capturas, `${nome}.png`), fullPage: true });
  await page.setViewportSize({ width: 375, height: 740 });
  const sobra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sobra, `${nome}: rolagem horizontal em 375 px`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: join(capturas, `${nome}--375.png`), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
}

describe('painel instalável', () => {
  it('tem manifesto válido, service worker ativo e é instalável no Chrome', async () => {
    await page.goto(`${origem}/entrar`);
    expect(await workerAtivo()).toEqual({
      script: `${origem}/sw-painel.js`,
      escopo: `${origem}/`,
    });
    const cdp = await contexto.newCDPSession(page);
    const manifesto = await cdp.send('Page.getAppManifest');
    expect(manifesto.url).toBe(`${origem}/pwa/painel.webmanifest`);
    expect(manifesto.errors).toEqual([]);
    const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
    expect(installabilityErrors).toEqual([]);
    await cdp.detach();
  });

  it('ativa os avisos e grava o aparelho para a conta', async () => {
    await entrar(pessoas.marina);
    await botao('Ativar avisos').waitFor();
    expect(await aparelhos()).toEqual([]);
    await conferir('01-avisos-desligados');

    await botao('Ativar avisos').click();
    await page.getByText('Avisos ativados', { exact: true }).waitFor();
    expect(await aparelhos()).toMatchObject([
      { userId: pessoas.marina.userId, endpoint: `${baseDoPush}/push/1`, chaves: aparelho.chaves },
    ]);
    const opcoes = await page.evaluate(() => localStorage.getItem('teste.push.opcoes'));
    expect(JSON.parse(opcoes!)).toEqual({
      userVisibleOnly: true,
      applicationServerKey: vapid.publica,
    });
    await conferir('02-avisos-ligados');

    await page.reload();
    await page.getByText('Avisos ativados', { exact: true }).waitFor();
    expect(await aparelhos()).toHaveLength(1);
  });

  it('um aviso enviado ao aparelho gravado aparece como notificação', async () => {
    const [gravado] = await aparelhos();
    const aviso = { titulo: 'Novo contato', texto: 'Casa na Rua das Acácias', caminho: '/leads' };
    expect(await webPush(vapid).enviar(gravado!, aviso)).toBe('entregue');
    const pedido = recebidos.at(-1)!;
    expect(pedido.url).toBe('/push/1');
    expect(conferirVapid(pedido.headers.authorization!, vapid.publica).corpo.aud).toBe(baseDoPush);
    const decifrado = aparelho.decifrar(pedido.corpo);
    expect(decifrado).toEqual(aviso);

    // O corpo decifrado é entregue ao service worker de verdade, como o navegador faria.
    const cdp = await contexto.newCDPSession(page);
    const registro = new Promise<string>((pronto) => {
      cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
        const nosso = registrations.find((r) => r.scopeURL === `${origem}/` && !r.isDeleted);
        if (nosso) pronto(nosso.registrationId);
      });
    });
    await cdp.send('ServiceWorker.enable');
    await cdp.send('ServiceWorker.deliverPushMessage', {
      origin: origem,
      registrationId: await registro,
      data: JSON.stringify(decifrado),
    });
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const registro = await navigator.serviceWorker.ready;
          const avisos = await registro.getNotifications();
          return avisos.map((n) => [n.title, n.body, (n.data as { url: string }).url]);
        }),
      )
      .toEqual([[aviso.titulo, aviso.texto, `${origem}/leads`]]);
    await cdp.detach();
  });

  it('convida a instalar, sem insistir depois de "Agora não"', async () => {
    // O Chrome sem janela não dispara o convite sozinho: o evento é simulado.
    const convidar = () =>
      page.evaluate(() => {
        const evento = new Event('beforeinstallprompt', { cancelable: true });
        Object.assign(evento, {
          prompt: () => Promise.resolve(void localStorage.setItem('teste.instalou', '1')),
        });
        window.dispatchEvent(evento);
      });
    await convidar();
    await conferir('03-convite');
    await botao('Instalar app').click();
    expect(await page.evaluate(() => localStorage.getItem('teste.instalou'))).toBe('1');
    expect(await botao('Instalar app').count()).toBe(0);

    await convidar();
    await botao('Agora não').click();
    await page.reload();
    await page.locator('main[data-ok="painel"][data-pronto]').waitFor();
    await convidar();
    await page.getByText('Avisos ativados', { exact: true }).waitFor();
    expect(await botao('Instalar app').count()).toBe(0);
  });

  it('desativa e ativa de novo', async () => {
    await botao('Desativar avisos').click();
    await botao('Ativar avisos').waitFor();
    expect(await aparelhos()).toEqual([]);
    expect(await doNavegador()).toBeNull();
    await botao('Ativar avisos').click();
    await page.getByText('Avisos ativados', { exact: true }).waitFor();
    expect(await aparelhos()).toHaveLength(1);
  });

  it('o cache não tem páginas, dados nem respostas autenticadas', async () => {
    for (const tela of ['/imoveis', '/leads', '/painel']) await page.goto(`${origem}${tela}`);
    await page.locator('main[data-ok="painel"][data-pronto]').waitFor();
    const guardado = await page.evaluate(async () => {
      const itens: { caminho: string; corpo: string }[] = [];
      for (const nome of await caches.keys()) {
        const cache = await caches.open(nome);
        for (const pedido of await cache.keys()) {
          const resposta = (await cache.match(pedido))!;
          itens.push({ caminho: new URL(pedido.url).pathname, corpo: await resposta.text() });
        }
      }
      return itens;
    });
    expect(guardado.some((i) => i.caminho.startsWith('/assets/'))).toBe(true);
    expect(guardado.filter((i) => !/^\/(assets|pwa)\//.test(i.caminho))).toEqual([]);
    const privado = [pessoas.marina.email, 'Marina Toledo', 'marina-toledo', pessoas.marina.userId];
    for (const { caminho, corpo } of guardado) {
      for (const dado of privado) expect(corpo.includes(dado), `${caminho}: ${dado}`).toBe(false);
    }
  });

  it('quem entra depois no mesmo navegador não herda os avisos de outra conta', async () => {
    const antes = await doNavegador();
    // A sessão da Marina some sem passar pelo botão Sair.
    await contexto.clearCookies();
    await entrar(pessoas.joao);
    await botao('Ativar avisos').waitFor();
    expect(await doNavegador()).toBeNull();
    await botao('Ativar avisos').click();
    await page.getByText('Avisos ativados', { exact: true }).waitFor();
    const gravados = await aparelhos();
    expect(gravados.find((a) => a.userId === pessoas.joao.userId)!.endpoint).not.toBe(antes);
  });

  it('sair da conta desliga os avisos do aparelho', async () => {
    await page.goto(`${origem}/entrar/duas-etapas`);
    await page.locator('main[data-pronto]').waitFor();
    await botao('Sair').click();
    await titulo('Entrar').waitFor();
    expect(await doNavegador()).toBeNull();
    const gravados = await aparelhos();
    expect(gravados.filter((a) => a.userId === pessoas.joao.userId)).toEqual([]);
  });

  it('a vitrine não registra service worker nem anuncia o app', async () => {
    const vitrine = `http://marina-toledo.localhost:${porta}`;
    for (const caminho of ['/', '/entrar']) {
      await page.goto(`${vitrine}${caminho}`, { waitUntil: 'networkidle' });
      const achado = await page.evaluate(async () => ({
        workers: (await navigator.serviceWorker.getRegistrations()).length,
        manifesto: document.querySelectorAll('link[rel="manifest"]').length,
      }));
      expect(achado, caminho).toEqual({ workers: 0, manifesto: 0 });
    }
  });

  it('no iPhone, ensina a adicionar à tela inicial', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'imobiliary-pwa-ios-'));
    const desktop = { contexto, page };
    // Só o aparelho é simulado (tela, toque e identificação); o motor continua o Chromium.
    ({ contexto, page } = await abrirNavegador(dir, devices['iPhone 13']));
    try {
      // O Safari não tem o convite do Chromium: o evento é barrado antes de chegar ao app.
      await contexto.addInitScript(() =>
        window.addEventListener('beforeinstallprompt', (e) => e.stopImmediatePropagation()),
      );
      await entrar(pessoas.marina);
      await page.getByText('Para instalar: Compartilhar › Adicionar à Tela de Início').waitFor();
      await page.screenshot({ path: join(capturas, '04-iphone.png'), fullPage: true });
    } finally {
      await contexto.close();
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      ({ contexto, page } = desktop);
    }
  });

  // Por último: derruba o servidor.
  it('sem servidor, o painel mostra "Sem conexão" em vez de uma página guardada', async () => {
    await page.goto(`${origem}/entrar`);
    await workerAtivo();
    await server.close();
    await page.goto(`${origem}/painel`);
    await titulo('Sem conexão').waitFor();
    await page.screenshot({ path: join(capturas, '05-sem-conexao.png') });
  });

  it('sem erros de página', () => {
    expect(problemas).toEqual([]);
  });
});
