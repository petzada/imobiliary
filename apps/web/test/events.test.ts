// Eventos de uso de ponta a ponta no workerd (E07-10, RF-62, RNF-72): app construído, banco
// temporário lido pelo login do papel da aplicação e um PostHog falso num servidor local.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { usageByListing, usageSummary, withOrg } from '@imobiliary/db';
import { fixtureOrg } from '@imobiliary/db/fixtures';
import { insertFixtures } from '@imobiliary/db/fixtures/insert';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { httpPath, type UsageEventType } from '@imobiliary/shared/contracts';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HYPERDRIVE_VAR } from '../../../scripts/local-env.mjs';

// Banco no Neon e workerd local: folga para máquina carregada.
vi.setConfig({ testTimeout: 180_000, hookTimeout: 300_000 });

const alfa = fixtureOrg({ chave: 'alfa', imoveis: 20, status: 'variados', agora: new Date() });
const beta = fixtureOrg({ chave: 'beta', imoveis: 2, agora: new Date() });
const open = alfa.listings.filter((item) => item.status === 'publicado');
const draft = alfa.listings.find((item) => item.status === 'rascunho')!;
const [first, second] = [open[0]!.id, open[1]!.id];
const VISITOR_IP = '203.0.113.7';

interface Captured {
  event: string;
  distinct_id: string;
  properties: Record<string, unknown>;
}
const captured: Captured[] = [];
let collector: Server;
let database: TestDatabase;
let login: Awaited<ReturnType<typeof connectAs>>;
const server = createTestHarness();

beforeAll(async () => {
  database = await createTestDatabase();
  await insertFixtures(database.db, [alfa, beta]);
  login = await connectAs(database.url, 'app');
  process.env[HYPERDRIVE_VAR] = login.url;
  collector = createServer((request, response) => {
    let body = '';
    request.on('data', (part: Buffer) => (body += part.toString()));
    request.on('end', () => {
      captured.push(JSON.parse(body) as Captured);
      response.end('{}');
    });
  });
  await new Promise<void>((done) => collector.listen(0, '127.0.0.1', done));
  await server.update({
    root: join(import.meta.dirname, '..'),
    workers: [
      {
        configPath: 'dist/server/wrangler.json',
        vars: {
          STUBS: 'off',
          POSTHOG_KEY: 'phc_teste',
          POSTHOG_HOST: `http://127.0.0.1:${(collector.address() as AddressInfo).port}`,
        },
      },
    ],
  });
  await server.listen();
});

afterAll(async () => {
  await server.close();
  collector?.close();
  delete process.env[HYPERDRIVE_VAR];
  await login?.close();
  await database?.drop();
});

/** Como o `sendBeacon` manda: texto, com os cabeçalhos do navegador e o que mais ele tiver. */
async function send(
  tipo: UsageEventType,
  listingId?: string,
  { org = 'alfa', bodyHost = '', site = 'same-origin' } = {},
) {
  const host = `${org}-exemplo.imobiliary.com.br`;
  const response = await server.fetch(`http://${host}${httpPath('event')}`, {
    method: 'POST',
    headers: {
      'content-type': 'text/plain;charset=UTF-8',
      'sec-fetch-site': site,
      cookie: 'sessao=ficticia',
      'cf-connecting-ip': VISITOR_IP,
    },
    body: JSON.stringify({ tipo, listingId, host: bodyHost || host }),
  });
  await response.body?.cancel();
  expect(response.headers.get('set-cookie')).toBeNull();
  return response.status;
}

const usage = (orgId: string) =>
  withOrg(login.db, { orgId }, async (tx) => ({
    resumo: await usageSummary(tx),
    imoveis: await usageByListing(tx, [first, second]),
  }));

describe('POST /api/v1/events', () => {
  it('as contagens batem com o que foi enviado, no banco, no painel e na análise', async () => {
    const counted: [UsageEventType, string?][] = [
      ['vitrine_view'],
      ['vitrine_view'],
      ['listing_open', first],
      ['listing_open', first],
      ['listing_open', second],
      ['contact_click', first],
      ['contact_click'],
      ['share', second],
    ];
    for (const [tipo, listingId] of counted) expect(await send(tipo, listingId)).toBe(204);
    // Ao mesmo tempo, como numa vitrine movimentada.
    const burst = await Promise.all(Array.from({ length: 12 }, () => send('vitrine_view')));
    expect(burst).toEqual(Array<number>(12).fill(204));

    // Aceitos sem contar: rascunho, imóvel de outra organização e inexistente.
    for (const listingId of [draft.id, beta.listings[0]!.id, 'nao-existe']) {
      expect(await send('listing_open', listingId)).toBe(204);
    }

    expect(await usage('fix-alfa')).toEqual({
      resumo: { vitrine30d: 14, fichas30d: 3, contatos30d: 2 },
      imoveis: new Map([
        [first, { fichas30d: 2, contatos30d: 1 }],
        [second, { fichas30d: 1, contatos30d: 0 }],
      ]),
    });
    expect((await usage('fix-beta')).resumo).toEqual({
      vitrine30d: 0,
      fichas30d: 0,
      contatos30d: 0,
    });

    const total = counted.length + burst.length;
    await vi.waitFor(() => expect(captured).toHaveLength(total), { timeout: 30_000 });
    const names = captured.map((item) => item.event);
    for (const [tipo, expected] of [
      ['vitrine_view', 14],
      ['listing_open', 3],
      ['contact_click', 2],
      ['share', 1],
    ] as const) {
      expect(names.filter((name) => name === tipo)).toHaveLength(expected);
    }
    expect(new Set(captured.map((item) => item.distinct_id)).size).toBe(total);
    for (const { properties } of captured) {
      expect(properties).toMatchObject({ org_id: 'fix-alfa', $process_person_profile: false });
    }
  });

  it('o banco guarda só totais: nada do visitante', async () => {
    const { rows } = await database.pool.query<Record<string, unknown>>(
      'SELECT * FROM usage_daily',
    );
    expect(Object.keys(rows[0]!).sort()).toEqual(
      ['dia', 'evento', 'id', 'listing_id', 'org_id', 'total'].sort(),
    );
    expect(rows).toHaveLength(6);
    expect(JSON.stringify([rows, captured])).not.toMatch(/203\.0\.113|ficticia/);
  });

  it('recusa outro site, host trocado e o domínio raiz, sem contar', async () => {
    const before = (await usage('fix-alfa')).resumo;
    expect(await send('vitrine_view', undefined, { site: 'cross-site' })).toBe(403);
    expect(
      await send('vitrine_view', undefined, { bodyHost: 'beta-exemplo.imobiliary.com.br' }),
    ).toBe(400);
    expect(await send('listing_open')).toBe(400);
    const root = await server.fetch(`http://imobiliary.com.br${httpPath('event')}`, {
      method: 'POST',
      headers: { 'sec-fetch-site': 'same-origin' },
      body: JSON.stringify({ tipo: 'vitrine_view', host: 'imobiliary.com.br' }),
    });
    expect(root.status).toBe(404);
    expect((await usage('fix-alfa')).resumo).toEqual(before);
  });
});
