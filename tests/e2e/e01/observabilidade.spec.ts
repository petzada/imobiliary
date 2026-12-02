// Telemetria na vitrine (E01-04, D28, RNF-72): o navegador fala só com o próprio site e o
// visitante não ganha cookie nem identificador. O repasse ao Sentry e ao PostHog, com `org_id`,
// é provado em apps/web/test/observability.test.ts.
import type { Page, Request } from '@playwright/test';
import { expect, test } from '../fixtures';

const isTelemetry = (request: Request) => new URL(request.url()).pathname === '/api/telemetria';

const sent = (page: Page, tipo: 'pagina' | 'erro') =>
  page.waitForRequest(
    (r) => isTelemetry(r) && (r.postDataJSON() as { tipo: string }).tipo === tipo,
  );

const storage = (page: Page) =>
  page.evaluate(async () => ({
    cookie: document.cookie,
    local: Object.keys(localStorage),
    session: Object.entries(sessionStorage),
    databases: (await indexedDB.databases()).map((db) => db.name),
  }));

test('a vitrine manda página e erro sem cookie nem identificador', async ({
  page,
  context,
  baseURL,
}) => {
  const address = new URL(baseURL!);
  address.hostname = 'marina-toledo.localhost';
  const external: string[] = [];
  const cookiesSet: string[] = [];
  page.on('request', (r) => {
    const { origin } = new URL(r.url());
    // Os tiles do mapa são do próprio produto (aqui, o Worker local de tiles): não é terceiro.
    if (origin !== address.origin && origin !== 'http://127.0.0.1:8788') external.push(r.url());
  });
  page.on('response', async (r) => {
    const cookie = await r.headerValue('set-cookie').catch(() => null);
    if (cookie) cookiesSet.push(cookie);
  });

  const view = sent(page, 'pagina');
  await page.goto(address.href);
  const first = await view;
  const body = first.postDataJSON() as { visita: string };
  expect(body).toMatchObject({ rota: '/(vitrine)/vitrine' });
  expect((await first.response())?.status()).toBe(204);

  const failure = sent(page, 'erro');
  await page.evaluate(() => {
    setTimeout(() => {
      throw new TypeError('erro forçado');
    });
  });
  expect((await failure).postDataJSON()).toMatchObject({
    nome: 'TypeError',
    rota: '/(vitrine)/vitrine',
    visita: body.visita,
  });

  const found = await storage(page);
  expect(await context.cookies()).toEqual([]);
  expect(cookiesSet).toEqual([]);
  expect(found).toMatchObject({ cookie: '', local: [], databases: [] });
  // Só a posição de rolagem do roteador (na aba); nada da telemetria.
  expect(found.session.filter(([key]) => !key.startsWith('tsr-scroll-restoration'))).toEqual([]);
  expect(JSON.stringify(found)).not.toContain(body.visita);
  expect(external).toEqual([]);

  // Mesmo havendo cookie no endereço, o pedido da vitrine não o leva.
  await context.addCookies([{ name: 'sessao', value: 'ficticia', url: address.origin }]);
  const again = sent(page, 'pagina');
  await page.reload();
  expect((await (await again).allHeaders()).cookie).toBeUndefined();
});

test('navegar sem recarregar conta outra página; no painel o pedido leva a sessão', async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: 'sessao', value: 'ficticia', url: baseURL! }]);
  const home = sent(page, 'pagina');
  await page.goto('/');
  await home;
  const next = sent(page, 'pagina');
  // Tela do painel que abre sem sessão: as demais exigem entrar (E09-02).
  await page.evaluate(() => history.pushState(null, '', '/entrar'));
  const request = await next;
  expect(request.postDataJSON()).toMatchObject({ rota: '/(painel)/entrar/' });
  expect((await request.allHeaders()).cookie).toBe('sessao=ficticia');
});
