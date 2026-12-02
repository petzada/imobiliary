// Eventos de uso no Chromium (E07-10, D28): abrir a vitrine conta uma visita pelo `sendBeacon`,
// uma por carregamento, sem cookie nem armazenamento no navegador do visitante.
import { resolve } from 'node:path';
import { usageSummary, withOrg } from '@imobiliary/db';
import { fixtureOrg } from '@imobiliary/db/fixtures';
import { insertFixtures } from '@imobiliary/db/fixtures/insert';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { chromium, type Browser } from 'playwright';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HYPERDRIVE_VAR } from '../../../../scripts/local-env.mjs';

const alfa = fixtureOrg({ chave: 'alfa', imoveis: 2, agora: new Date() });

let database: TestDatabase;
let login: Awaited<ReturnType<typeof connectAs>>;
let browser: Browser;
let vitrine: string;
const server = createTestHarness();

beforeAll(async () => {
  database = await createTestDatabase();
  await insertFixtures(database.db, [alfa]);
  login = await connectAs(database.url, 'app');
  process.env[HYPERDRIVE_VAR] = login.url;
  await server.update({
    root: resolve(import.meta.dirname, '../..'),
    workers: [{ configPath: 'dist/server/wrangler.json', vars: { STUBS: 'off' } }],
  });
  const { url } = await server.listen();
  vitrine = `http://alfa-exemplo.localhost:${url.port}`;
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser?.close();
  await server.close();
  delete process.env[HYPERDRIVE_VAR];
  await login?.close();
  await database?.drop();
});

const views = async () => (await withOrg(login.db, { orgId: 'fix-alfa' }, usageSummary)).vitrine30d;

const reaches = (expected: number) =>
  vi.waitFor(async () => expect(await views()).toBe(expected), { timeout: 30_000, interval: 250 });

describe('vitrine no navegador', () => {
  it('conta uma visita por carregamento, sem cookie nem armazenamento', async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const external: string[] = [];
    const bodies: unknown[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      // Os tiles do mapa são do próprio produto (aqui, o Worker local de tiles): não é terceiro.
      if (url.origin !== vitrine && url.origin !== 'http://127.0.0.1:8788') external.push(url.href);
      if (url.pathname === '/api/v1/events') bodies.push(request.postDataJSON());
    });

    await page.goto(`${vitrine}/vitrine`);
    await reaches(1);
    // Mudar os filtros não é outra visita.
    await page.evaluate(() => history.pushState(null, '', '/vitrine?quartos=2'));
    await page.reload();
    await reaches(2);

    const view = { tipo: 'vitrine_view', host: new URL(vitrine).host };
    expect(bodies).toEqual([view, view]);
    expect(external).toEqual([]);
    expect(await context.cookies()).toEqual([]);
    const stored = await page.evaluate(() => ({
      local: Object.keys(localStorage),
      // A posição de rolagem é do roteador, só na aba.
      session: Object.keys(sessionStorage).filter((key) => !key.startsWith('tsr-')),
    }));
    expect(stored).toEqual({ local: [], session: [] });
    await context.close();
  });
});
