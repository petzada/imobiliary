// Eventos de uso (E07-10, RF-62, RNF-72), com o login do papel da aplicação: só conta o que a
// vitrine mostra, cada organização soma e lê só o seu, e a consulta do painel (E10-08) olha 30 dias.
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  recordUsage,
  usageByListing,
  usageSummary,
  withOrg,
  type Transaction,
  type UsageCount,
} from '../src';
import { fixtureOrg } from '../src/fixtures';
import { insertFixtures } from '../src/fixtures/insert';
import * as schema from '../src/schema';
import { connectAs, createTestDatabase, type TestDatabase } from '../src/testing';

const alfa = fixtureOrg({ chave: 'alfa', imoveis: 20, status: 'variados', agora: new Date() });
const beta = fixtureOrg({ chave: 'beta', imoveis: 2, agora: new Date() });
const open = alfa.listings.filter((item) => item.status === 'publicado');
const draft = alfa.listings.find((item) => item.status === 'rascunho')!;
const [first, second] = [open[0]!.id, open[1]!.id];

let owner: TestDatabase;
let app: Awaited<ReturnType<typeof connectAs>>;

beforeAll(async () => {
  owner = await createTestDatabase();
  await insertFixtures(owner.db, [alfa, beta]);
  app = await connectAs(owner.url, 'app');
});
afterAll(async () => {
  await app?.close();
  await owner?.drop();
});

const as = <T>(orgId: string, run: (tx: Transaction) => Promise<T>) =>
  withOrg(app.db, { orgId }, run);
const record = (count: UsageCount, orgId = 'fix-alfa', ceiling?: number) =>
  as(orgId, (tx) => recordUsage(tx, count, ceiling));
const rows = async () =>
  (
    await owner.pool.query<{ org_id: string; listing_id: string | null; total: number }>(
      'SELECT org_id, listing_id, evento, total FROM usage_daily ORDER BY org_id, listing_id, evento',
    )
  ).rows;
const clear = () => owner.db.delete(schema.usageDaily);

describe('gravação', () => {
  it('soma numa linha por organização, imóvel, dia e evento', async () => {
    await clear();
    for (const count of [
      { evento: 'vitrine_view' },
      { evento: 'vitrine_view', listingId: first },
      { evento: 'listing_open', listingId: first },
      { evento: 'listing_open', listingId: first },
    ] satisfies UsageCount[]) {
      expect(await record(count)).toBe(true);
    }
    expect(await rows()).toEqual([
      { org_id: 'fix-alfa', listing_id: first, evento: 'listing_open', total: 2 },
      { org_id: 'fix-alfa', listing_id: null, evento: 'vitrine_view', total: 2 },
    ]);
    const [day] = (
      await owner.db.execute<{ certo: boolean }>(sql`SELECT bool_and(
        dia = (now() AT TIME ZONE 'America/Sao_Paulo')::date) AS certo FROM usage_daily`)
    ).rows;
    expect(day!.certo).toBe(true);
  });

  it('não conta imóvel que a vitrine não mostra nem o de outra organização', async () => {
    await clear();
    for (const listingId of [draft.id, beta.listings[0]!.id, 'nao-existe']) {
      expect(await record({ evento: 'listing_open', listingId })).toBe(false);
    }
    expect(await rows()).toEqual([]);
  });

  it('não conta vitrine fora do ar', async () => {
    await clear();
    const status = (value: string) =>
      owner.pool.query("UPDATE organization SET status_conta = $1 WHERE id = 'fix-beta'", [value]);
    await status('suspensa');
    expect(await record({ evento: 'vitrine_view' }, 'fix-beta')).toBe(false);
    expect(
      await record({ evento: 'listing_open', listingId: beta.listings[0]!.id }, 'fix-beta'),
    ).toBe(false);
    await status('ativa');
    expect(await record({ evento: 'vitrine_view' }, 'fix-beta')).toBe(true);
  });

  it('para no teto diário do contador', async () => {
    await clear();
    const count = { evento: 'contact_click', listingId: first } as const;
    const results = [];
    for (let i = 0; i < 3; i++) results.push(await record(count, 'fix-alfa', 2));
    expect(results).toEqual([true, true, false]);
    expect((await rows())[0]!.total).toBe(2);
  });

  it('não perde somas simultâneas', async () => {
    await clear();
    await Promise.all(Array.from({ length: 8 }, () => record({ evento: 'vitrine_view' })));
    expect((await rows())[0]!.total).toBe(8);
  });
});

describe('consulta do painel', () => {
  it('soma os últimos 30 dias da organização do contexto, por imóvel e no total', async () => {
    await clear();
    // [organização, imóvel, evento, dias atrás, total]
    const seeded = [
      ['fix-alfa', null, 'vitrine_view', 0, 5],
      ['fix-alfa', null, 'vitrine_view', 29, 2],
      ['fix-alfa', null, 'vitrine_view', 30, 100],
      ['fix-alfa', first, 'listing_open', 1, 4],
      ['fix-alfa', first, 'listing_open', 31, 100],
      ['fix-alfa', first, 'contact_click', 2, 1],
      ['fix-alfa', first, 'share', 2, 9],
      ['fix-alfa', second, 'listing_open', 0, 3],
      ['fix-alfa', null, 'contact_click', 0, 2],
      ['fix-beta', null, 'vitrine_view', 0, 7],
      ['fix-beta', beta.listings[0]!.id, 'listing_open', 0, 7],
    ] as const;
    for (const [org, listing, event, age, total] of seeded) {
      await owner.pool.query(
        `INSERT INTO usage_daily (org_id, listing_id, dia, evento, total)
         VALUES ($1, $2, (now() AT TIME ZONE 'America/Sao_Paulo')::date - $4::int, $3, $5)`,
        [org, listing, event, age, total],
      );
    }
    expect(await as('fix-alfa', usageSummary)).toEqual({
      vitrine30d: 7,
      fichas30d: 7,
      contatos30d: 3,
    });
    const ids = [first, second, draft.id, beta.listings[0]!.id];
    expect(await as('fix-alfa', (tx) => usageByListing(tx, ids))).toEqual(
      new Map([
        [first, { fichas30d: 4, contatos30d: 1 }],
        [second, { fichas30d: 3, contatos30d: 0 }],
        [draft.id, { fichas30d: 0, contatos30d: 0 }],
        // De outra organização: o RLS não deixa ler.
        [beta.listings[0]!.id, { fichas30d: 0, contatos30d: 0 }],
      ]),
    );
    expect(await as('fix-alfa', (tx) => usageByListing(tx, []))).toEqual(new Map());
  });

  it('sem eventos devolve zeros', async () => {
    await clear();
    expect(await as('fix-beta', usageSummary)).toEqual({
      vitrine30d: 0,
      fichas30d: 0,
      contatos30d: 0,
    });
  });
});
