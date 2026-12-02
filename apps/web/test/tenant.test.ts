// O middleware no Worker construído, consultando um banco temporário (E01-06).
import { join } from 'node:path';
import { createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import * as testing from '@imobiliary/db/testing';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HYPERDRIVE_VAR } from '../../../scripts/local-env.mjs';

// Banco no Neon e workerd local: folga para máquina carregada.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 });

const root = join(import.meta.dirname, '..');
const harness = (vars?: Record<string, string>) =>
  createTestHarness({ root, workers: [{ configPath: 'dist/server/wrangler.json', vars }] });

/** Sem banco: o endereço fictício do wrangler.jsonc. */
const offline = harness();
const server = harness();
const withoutStubs = harness({ STUBS: 'off' });

type Login = (url: string, kind: 'app') => Promise<{ url: string; close: () => Promise<void> }>;
/** Com a E02-02, o app conecta com um login do papel da aplicação (o dono ignora o RLS). */
const connectAs = (testing as unknown as Record<string, Login | undefined>).connectAs;

let database: TestDatabase;
let closeLogin: (() => Promise<void>) | undefined;

beforeAll(async () => {
  delete process.env[HYPERDRIVE_VAR];
  await offline.listen();

  database = await createTestDatabase();
  await database.pool.query(`
    INSERT INTO organization (id, nome, slug) VALUES
      ('org-alfa', 'Alfa', 'alfa-imoveis'), ('org-beta', 'Beta', 'beta-imoveis'),
      ('org-gama', 'Gama', 'gama-imoveis');
    INSERT INTO domain (org_id, host, tipo, status_ssl) VALUES
      ('org-gama', 'gamaimoveis.com.br', 'proprio', 'ativo'),
      ('org-beta', 'betaimoveis.com.br', 'proprio', 'pendente'),
      ('org-alfa', 'tomado.imobiliary.com.br', 'proprio', 'ativo');
  `);
  const login = await connectAs?.(database.url, 'app');
  closeLogin = login?.close;
  process.env[HYPERDRIVE_VAR] = login?.url ?? database.url;
  await Promise.all([server.listen(), withoutStubs.listen()]);
});

afterAll(async () => {
  await Promise.all([offline.close(), server.close(), withoutStubs.close()]);
  delete process.env[HYPERDRIVE_VAR];
  await closeLogin?.();
  await database?.drop();
});

const page = async (url: string, target = server) => {
  const response = await target.fetch(url, { redirect: 'manual' });
  const html = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    html,
    org: /<meta name="imobiliary:org" content="([^"]+)"/.exec(html)?.[1],
    rota: /<main data-ok="([^"]+)">/.exec(html)?.[1],
  };
};

describe('organização pelo host', () => {
  it.each([
    ['http://alfa-imoveis.imobiliary.com.br/', 'alfa-imoveis'],
    ['http://beta-imoveis.imobiliary.com.br/', 'beta-imoveis'],
    ['http://alfa-imoveis.localhost/', 'alfa-imoveis'],
    ['http://gamaimoveis.com.br/', 'gama-imoveis'],
  ])('%s mostra a vitrine de %s em /', async (url, org) => {
    expect(await page(url)).toMatchObject({ status: 200, rota: 'vitrine', org });
  });

  it.each(['http://imobiliary.com.br/', 'http://www.imobiliary.com.br/'])(
    '%s mostra o site de vendas, sem organização',
    async (url) => {
      const result = await page(url);
      expect(result).toMatchObject({ status: 200, rota: 'site' });
      expect(result.org).toBeUndefined();
    },
  );

  it.each([
    'http://nao-existe.imobiliary.com.br/',
    'http://nao-existe.imobiliary.com.br/painel',
    'http://desconhecido.com.br/',
    'http://betaimoveis.com.br/', // domínio ainda não ativo
    'http://tomado.imobiliary.com.br/', // linha em `domain` não toma subdomínio
    'http://a.alfa-imoveis.imobiliary.com.br/',
  ])('%s responde a página 404 do produto', async (url) => {
    const result = await page(url);
    expect(result.status).toBe(404);
    expect(result.html).toContain('<main>Página não encontrada</main>');
    expect(result.headers.get('cache-control')).toBe('no-store');
  });

  it('/vitrine no subdomínio redireciona para /, com a busca', async () => {
    const result = await page('http://alfa-imoveis.imobiliary.com.br/vitrine?cidade=x');
    expect(result.status).toBe(307);
    expect(result.headers.get('location')).toBe('/?cidade=x');
  });

  it('API e server functions de host desconhecido respondem 404 em JSON', async () => {
    // O CSRF vem antes: a chamada precisa parecer do próprio site.
    const headers = { 'sec-fetch-site': 'same-origin' };
    for (const path of ['/api/v1/vitrine/listings.geojson', '/_serverFn/qualquer']) {
      const response = await server.fetch(`http://nao-existe.imobiliary.com.br${path}`, {
        headers,
      });
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ code: 'nao_encontrado' });
    }
    const known = 'http://alfa-imoveis.imobiliary.com.br/api/v1/vitrine/listings.geojson';
    expect((await server.fetch(known)).status).toBe(200);
  });

  it('/api/health responde em qualquer host', async () => {
    const response = await offline.fetch('http://nao-existe.imobiliary.com.br/api/health');
    expect(response.status).toBe(200);
  });
});

describe('demonstração e falhas', () => {
  it('com STUBS=demo, os subdomínios de demonstração funcionam mesmo sem banco', async () => {
    for (const target of [server, offline]) {
      for (const slug of ['marina-toledo', 'imoveis-exemplo']) {
        expect(await page(`http://${slug}.localhost/`, target)).toMatchObject({ org: slug });
      }
    }
  });

  it('sem STUBS=demo, não há organização de demonstração', async () => {
    expect((await page('http://marina-toledo.localhost/', withoutStubs)).status).toBe(404);
    expect(await page('http://alfa-imoveis.localhost/', withoutStubs)).toMatchObject({
      org: 'alfa-imoveis',
    });
  });

  it('banco fora do ar é 503, não 404', async () => {
    const result = await page('http://alfa-imoveis.imobiliary.com.br/', offline);
    expect(result.status).toBe(503);
    expect(result.html).toContain('Serviço indisponível');
    expect((await page('http://imobiliary.com.br/', offline)).status).toBe(200);
  });
});
