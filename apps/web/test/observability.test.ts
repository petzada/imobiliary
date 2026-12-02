// Erro forçado e evento de página no Worker construído (E01-04), com Sentry e PostHog falsos
// num servidor local e sem banco (organização de demonstração).
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { DEMO_ORG_ID } from '@imobiliary/shared/stubs';
import { createTestHarness, unstable_readConfig } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Os testes sobem o workerd: folga para máquina carregada.
vi.setConfig({ testTimeout: 180_000, hookTimeout: 240_000 });
/** Prazo das esperas e do envio no Worker: só é gasto inteiro quando há defeito. */
const FOLGA = 60_000;

const root = join(import.meta.dirname, '..');
const harness = (vars: Record<string, string>) =>
  createTestHarness({
    root,
    workers: [{ configPath: 'dist/server/wrangler.json', vars: { STUBS: 'demo', ...vars } }],
  });
const VITRINE = 'http://marina-toledo.localhost';

const received: { path: string; body: string }[] = [];
let collector: Server;
let withKeys: ReturnType<typeof createTestHarness>;
const withoutKeys = harness({ ERRO_FORCADO: 'on' });
const regular = harness({});

beforeAll(async () => {
  collector = createServer((request, response) => {
    let body = '';
    request.on('data', (part: Buffer) => (body += part.toString()));
    request.on('end', () => {
      received.push({ path: request.url ?? '', body });
      response.end('{}');
    });
  });
  await new Promise<void>((done) => collector.listen(0, '127.0.0.1', done));
  const origin = `127.0.0.1:${(collector.address() as AddressInfo).port}`;
  withKeys = harness({
    ERRO_FORCADO: 'on',
    // O padrão de 2 s abandona o envio quando a máquina está carregada, e o evento se perde.
    TELEMETRY_TIMEOUT_MS: String(FOLGA),
    SENTRY_DSN: `http://chave@${origin}/1`,
    POSTHOG_KEY: 'phc_teste',
    POSTHOG_HOST: `http://${origin}`,
  });
  await Promise.all([withKeys.listen(), withoutKeys.listen(), regular.listen()]);
});

afterAll(async () => {
  await Promise.all([withKeys?.close(), withoutKeys.close(), regular.close()]);
  collector?.close();
});

const until = <T>(check: () => T) => vi.waitFor(check, { timeout: FOLGA, interval: 100 });

const arrived = (path: string) =>
  until(() => {
    const found = received.find((r) => r.path === path);
    expect(found, `nada chegou em ${path}\n${logs(withKeys)}`).toBeDefined();
    return found!.body;
  });

const pageView = (target: typeof regular, site = 'same-origin') =>
  target.fetch(`${VITRINE}/api/telemetria`, {
    method: 'POST',
    headers: { 'sec-fetch-site': site, 'content-type': 'application/json' },
    body: JSON.stringify({ tipo: 'pagina', rota: '/(vitrine)/vitrine', visita: 'visita-teste' }),
  });

const logs = (target: typeof regular) =>
  target
    .getLogs()
    .map((log) => log.message)
    .join('\n');

/** Os logs vêm do workerd por outro canal, que pode chegar depois da resposta: espera por eles. */
const logged = (target: typeof regular, ...expected: RegExp[]) =>
  until(() => {
    const output = logs(target);
    for (const pattern of expected) expect(output).toMatch(pattern);
    return output;
  });

describe('com chaves', () => {
  it('erro forçado responde 500 sem detalhes e chega ao Sentry com org_id', async () => {
    const response = await withKeys.fetch(`${VITRINE}/api/erro-forcado`);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      code: 'erro_interno',
      message: 'Algo deu errado. Tente de novo',
    });
    const body = await arrived('/api/1/envelope/');
    expect(JSON.parse(body.split('\n')[2] ?? '')).toMatchObject({
      tags: { org_id: DEMO_ORG_ID, org_slug: 'marina-toledo', runtime: 'web' },
      exception: { values: [{ type: 'Error', value: 'Erro forçado: [email] em [coordenada]' }] },
    });
    expect(await logged(withKeys, /erro-capturado/)).not.toMatch(/contato@|23\.663912/);
  });

  it('evento de página chega ao PostHog anônimo, com org_id e sem cookie', async () => {
    const response = await pageView(withKeys);
    expect(response.status).toBe(204);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(JSON.parse(await arrived('/i/v0/e/'))).toMatchObject({
      api_key: 'phc_teste',
      event: '$pageview',
      distinct_id: 'anon-visita-teste',
      properties: { org_id: DEMO_ORG_ID, area: 'vitrine', $process_person_profile: false },
    });
  });

  it('pedido de outro site é recusado', async () => {
    expect((await pageView(withKeys, 'cross-site')).status).toBe(403);
  });
});

describe('sem chaves', () => {
  it('erro e evento ficam no console estruturado do Worker', async () => {
    expect((await withoutKeys.fetch(`${VITRINE}/api/erro-forcado`)).status).toBe(500);
    expect((await pageView(withoutKeys)).status).toBe(204);
    const output = await logged(
      withoutKeys,
      /erro-capturado[\s\S]*org_id: 'org-demo/,
      /analytics-local[\s\S]*\$pageview/,
    );
    expect(output).not.toMatch(/contato@|23\.663912/);
  });

  it('a rota de erro forçado não existe sem ERRO_FORCADO', async () => {
    expect((await regular.fetch(`${VITRINE}/api/erro-forcado`)).status).toBe(404);
  });
});

describe.each(['dev', 'preview', 'prod'])('ambiente %s', (env) => {
  it.each(['web', 'jobs'])('%s grava no Workers Logs e não liga o erro forçado', (app) => {
    const config = unstable_readConfig({ config: join(root, `../${app}/wrangler.jsonc`), env });
    expect(config.observability?.enabled).toBe(true);
    expect(config.vars).not.toHaveProperty('ERRO_FORCADO');
  });
});
