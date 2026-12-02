// Chromium na vitrine (E01-04, D28, RNF-72): o evento de página e o erro forçado chegam ao
// PostHog e ao Sentry (falsos) com `org_id`, e o visitante não ganha cookie nem identificador.
// Sem banco: usa a organização de demonstração.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { DEMO_ORG_ID } from '@imobiliary/shared/stubs';
import { type Browser, type BrowserContext, chromium, type Page, type Request } from 'playwright';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

interface Captured {
  event: string;
  distinct_id: string;
  properties: Record<string, unknown>;
}

const root = resolve(import.meta.dirname, '../..');
const posthog: Captured[] = [];
const sentry: string[] = [];
const requests: Request[] = [];
const cookiesSet: string[] = [];

let collector: Server;
let server: ReturnType<typeof createTestHarness>;
let browser: Browser;
let context: BrowserContext;
let page: Page;
let origin: string;

beforeAll(async () => {
  collector = createServer((request, response) => {
    let body = '';
    request.on('data', (part: Buffer) => (body += part.toString()));
    request.on('end', () => {
      if (request.url === '/i/v0/e/') posthog.push(JSON.parse(body) as Captured);
      else sentry.push(body.split('\n')[2] ?? '');
      response.end('{}');
    });
  });
  await new Promise<void>((done) => collector.listen(0, '127.0.0.1', done));
  const fake = `127.0.0.1:${(collector.address() as AddressInfo).port}`;
  server = createTestHarness({
    root,
    workers: [
      {
        configPath: 'dist/server/wrangler.json',
        vars: {
          STUBS: 'demo',
          SENTRY_DSN: `http://chave@${fake}/1`,
          POSTHOG_KEY: 'phc_teste',
          POSTHOG_HOST: `http://${fake}`,
        },
      },
    ],
  });
  const { port } = (await server.listen()).url;
  origin = `http://marina-toledo.localhost:${port}`;
  browser = await chromium.launch().catch(() => chromium.launch({ channel: 'msedge' }));
  context = await browser.newContext();
  page = await context.newPage();
  page.on('request', (request) => requests.push(request));
  page.on('response', async (response) => {
    const cookie = await response.headerValue('set-cookie').catch(() => null);
    if (cookie) cookiesSet.push(cookie);
  });
});

afterAll(async () => {
  await browser?.close();
  await server?.close();
  collector?.close();
});

const until = <T>(read: () => T | undefined) =>
  vi.waitFor(
    () => {
      const found = read();
      expect(found).toBeDefined();
      return found!;
    },
    { timeout: 30_000, interval: 100 },
  );

const pageView = (rota: string) => until(() => posthog.find((e) => e.properties.rota === rota));
const telemetry = () => requests.filter((r) => r.url() === `${origin}/api/telemetria`);

const storage = () =>
  page.evaluate(async () => ({
    cookie: document.cookie,
    local: Object.entries(localStorage),
    session: Object.entries(sessionStorage),
    databases: (await indexedDB.databases()).map((db) => db.name),
  }));

describe('vitrine pública', () => {
  it('evento de página chega com org_id, anônimo', async () => {
    await page.goto(`${origin}/`);
    const event = await pageView('/(vitrine)/vitrine');
    expect(event).toMatchObject({
      event: '$pageview',
      distinct_id: expect.stringMatching(/^anon-/) as string,
      properties: { org_id: DEMO_ORG_ID, area: 'vitrine', $process_person_profile: false },
    });
    expect(posthog).toHaveLength(1);
  });

  it('erro forçado no navegador chega ao Sentry com org_id e sem dado pessoal', async () => {
    await page.evaluate(() => {
      setTimeout(() => {
        throw new TypeError('falha ao avisar maria@exemplo.test (11) 98765-4321');
      });
    });
    const body = await until(() => sentry[0]);
    expect(JSON.parse(body)).toMatchObject({
      tags: { org_id: DEMO_ORG_ID, runtime: 'navegador', rota: '/(vitrine)/vitrine' },
      exception: { values: [{ type: 'TypeError', value: 'falha ao avisar [email] [telefone]' }] },
    });
    expect(body).not.toMatch(/maria|98765/);
  });

  it('não grava cookie nem identificador no navegador do visitante', async () => {
    const visit = posthog[0]!.distinct_id.replace('anon-', '');
    const found = await storage();
    expect(await context.cookies()).toEqual([]);
    expect(cookiesSet).toEqual([]);
    expect(found).toMatchObject({ cookie: '', local: [], databases: [] });
    // Só a posição de rolagem do roteador (aba atual); nada da telemetria.
    expect(found.session.filter(([key]) => !key.startsWith('tsr-scroll-restoration'))).toEqual([]);
    expect(JSON.stringify(found)).not.toContain(visit);
  });

  it('o navegador só fala com o próprio site', () => {
    expect(requests.map((r) => new URL(r.url()).origin).filter((o) => o !== origin)).toEqual([]);
  });

  it('mesmo havendo cookie, o pedido de telemetria da vitrine não o envia', async () => {
    await context.addCookies([{ name: 'sessao', value: 'ficticia', url: origin }]);
    requests.length = 0;
    await page.reload();
    const sent = await until(() => telemetry()[0]);
    expect((await sent.allHeaders()).cookie).toBeUndefined();
  });

  it('navegar sem recarregar conta outra página; no painel o pedido leva a sessão', async () => {
    requests.length = 0;
    await page.evaluate(() => history.pushState(null, '', '/leads'));
    const event = await pageView('/(painel)/leads/');
    // Sem autenticação ainda (E09), o painel também é anônimo.
    expect(event.properties).toMatchObject({ area: 'painel', $process_person_profile: false });
    const sent = await until(() => telemetry()[0]);
    expect((await sent.allHeaders()).cookie).toBe('sessao=ficticia');
  });
});
