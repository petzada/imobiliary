// Cada HTTP público e webhook do contrato responde com o stub no Worker construído.
import { join } from 'node:path';
import {
  HTTP_ENDPOINTS,
  type HttpName,
  httpPath,
  WEBHOOKS,
  type WebhookName,
} from '@imobiliary/shared/contracts';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Os testes sobem o workerd: folga para máquina carregada.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const worker = { root: join(import.meta.dirname, '..'), configPath: 'dist/server/wrangler.json' };
const harness = (vars?: Record<string, string>) =>
  createTestHarness({ root: worker.root, workers: [{ configPath: worker.configPath, vars }] });

const server = harness();
const disabled = harness({ STUBS: 'off' });

beforeAll(() => Promise.all([server.listen(), disabled.listen()]));
afterAll(() => Promise.all([server.close(), disabled.close()]));

const person = {
  nome: 'Ana Souza',
  telefone: '11912345678',
  consentimentos: { contato: true, textoVersao: 'v1' },
  turnstileToken: 'token-de-teste',
};

/**
 * `tile` e `coverageManifest` são do `apps/tiles`. A carteira e a ficha leem o banco (E07-09) e só
 * respondem com o stub nas vitrines de demonstração; os eventos de uso gravam no banco (E07-10,
 * `events.test.ts`). Ver abaixo.
 */
type WebName = Exclude<
  HttpName,
  'tile' | 'coverageManifest' | 'vitrineListings' | 'listing' | 'event'
>;
const requests: Record<WebName, { path?: Record<string, string>; body?: unknown }> = {
  listingNearby: { path: { id: 'a3' } },
  leadWhatsapp: { body: { listingId: 'a3', utm: {}, turnstileToken: 'token-de-teste' } },
  visitRequest: { body: { ...person, listingId: 'a3', dia: '2026-12-10', periodo: 'manha' } },
  unlock: { path: { listingId: 'a3' }, body: person },
  report: {
    body: { listingId: 'a3', motivo: 'indisponivel', turnstileToken: 'token-de-teste' },
  },
  privacyRequest: { body: { contato: 'ana@exemplo.com.br', tipo: 'acesso' } },
  privacyVerify: { body: { contato: 'ana@exemplo.com.br', codigo: '000000' } },
  visitConfirm: { path: { token: 'token-de-demonstracao' } },
  listingAvailable: { path: { tokenAssinado: 'token-de-demonstracao' } },
  vrsyncFeed: { path: { token: 'token-de-demonstracao' } },
  ogImage: { path: { listingId: 'a3' } },
  sitemap: {},
  robots: {},
};

const call = (name: WebName, target = server) => {
  const { path = {}, body } = requests[name];
  const url = httpPath(name).replace(/\{(\w+)\}/g, (_, key: string) => path[key] ?? '');
  return target.fetch(url, {
    method: HTTP_ENDPOINTS[name].method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
};

describe.each(Object.keys(requests) as WebName[])('%s', (name) => {
  it('responde o stub conforme o contrato', async () => {
    const endpoint = HTTP_ENDPOINTS[name];
    const response = await call(name);
    expect(response.status).toBe(endpoint.status);
    expect(response.headers.get('cache-control')).toBe('no-store');
    if (!endpoint.contentType) return;
    expect(response.headers.get('content-type')).toBe(endpoint.contentType);
    const type = endpoint.contentType;
    const body = type.includes('json')
      ? await response.json()
      : type === 'image/png'
        ? new Uint8Array(await response.arrayBuffer())
        : await response.text();
    expect(endpoint.response.safeParse(body).error).toBeUndefined();
  });
});

describe('carteira e ficha', () => {
  const demo = 'http://marina-toledo.localhost';

  it.each([
    ['vitrineListings', httpPath('vitrineListings')],
    ['listing', httpPath('listing').replace('{id}', 'a3')],
  ] as const)('%s: stub na vitrine de demonstração, sem cache', async (name, path) => {
    const endpoint = HTTP_ENDPOINTS[name];
    const response = await server.fetch(demo + path);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-type')).toBe(endpoint.contentType);
    expect(endpoint.response.safeParse(await response.json()).error).toBeUndefined();
  });

  it('imóvel que a demonstração não tem responde 404', async () => {
    const response = await server.fetch(`${demo}/api/v1/listings/nao-existe`);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'nao_encontrado' });
  });

  it('o domínio raiz não tem vitrine; sem STUBS=demo e sem banco, nada de stub', async () => {
    expect((await server.fetch(httpPath('vitrineListings'))).status).toBe(404);
    expect((await disabled.fetch(demo + httpPath('vitrineListings'))).status).toBe(503);
  });
});

describe('eventos de uso', () => {
  const send = (target: typeof server) =>
    target.fetch(`http://marina-toledo.localhost${httpPath('event')}`, {
      method: 'POST',
      headers: { 'sec-fetch-site': 'same-origin' },
      body: JSON.stringify({ tipo: 'vitrine_view', host: 'marina-toledo.localhost' }),
    });

  it('a vitrine de demonstração aceita sem banco; sem STUBS=demo e sem banco, 503', async () => {
    const response = await send(server);
    expect(response.status).toBe(HTTP_ENDPOINTS.event.status);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect((await send(disabled)).status).toBe(503);
  });
});

describe('erros do contrato', () => {
  it('entrada inválida volta com code, message e campos', async () => {
    const response = await server.fetch('/api/v1/reports', { method: 'POST', body: '{}' });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      code: 'validacao',
      campos: expect.any(Array) as unknown,
    });
  });

  it('imóvel desconhecido responde 404', async () => {
    const response = await server.fetch('/api/v1/listings/nao-existe');
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'nao_encontrado' });
  });
});

const webhooks: Record<WebhookName, { headers: Record<string, string>; body: unknown }> = {
  asaas: {
    headers: { 'asaas-access-token': 'segredo-de-teste' },
    body: { id: 'evt_1', event: 'PAYMENT_RECEIVED' },
  },
  whatsmiau: {
    headers: { 'x-webhook-secret': 'segredo-de-teste' },
    body: { event: 'connection.update', instance: 'plataforma', data: { state: 'open' } },
  },
  pipeline: {
    headers: { 'x-pipeline-signature': `sha256=${'a'.repeat(64)}` },
    body: {
      codigoIbge: '3547809',
      execucaoId: 'execucao-1',
      ocorridoEm: '2026-12-02T12:00:00Z',
      status: 'publicado',
      versao: 'v1',
    },
  },
};

describe.each(Object.keys(webhooks) as WebhookName[])('webhook %s', (name) => {
  const { headers, body } = webhooks[name];

  it('aceita o evento do contrato', async () => {
    const init = { method: 'POST', headers, body: JSON.stringify(body) };
    const response = await server.fetch(WEBHOOKS[name].path, init);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('recusa sem o cabeçalho de autenticação', async () => {
    const init = { method: 'POST', body: JSON.stringify(body) };
    expect((await server.fetch(WEBHOOKS[name].path, init)).status).toBe(401);
  });
});

describe('sem STUBS=demo', () => {
  it.each(Object.keys(requests) as WebName[])('%s responde 501', async (name) => {
    const response = await call(name, disabled);
    expect(response.status).toBe(501);
    expect(await response.json()).toMatchObject({ code: 'nao_implementado' });
  });

  it.each(Object.keys(webhooks) as WebhookName[])('webhook %s responde 501', async (name) => {
    const { headers, body } = webhooks[name];
    const init = { method: 'POST', headers, body: JSON.stringify(body) };
    expect((await disabled.fetch(WEBHOOKS[name].path, init)).status).toBe(501);
  });
});
