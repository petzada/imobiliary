// Feed VRSync de ponta a ponta (RF-48): app construído no workerd, lendo um banco temporário pelo
// login do papel da aplicação; token pelo mesmo código das server functions do painel.
import { join } from 'node:path';
import { withOrg } from '@imobiliary/db';
import { fixtureOrg } from '@imobiliary/db/fixtures';
import { insertFixtures } from '@imobiliary/db/fixtures/insert';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { FeedExport } from '@imobiliary/shared/contracts';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HYPERDRIVE_VAR } from '../../../scripts/local-env.mjs';
// Só de teste: o analisador de XML é dependência de desenvolvimento do `shared`.
import { conformance, listingsOf, textOf } from '../../../packages/shared/src/vrsync/conformance';
import { feedToken, type FeedMember, rotateFeedToken } from '../src/server/exports/feed';

// Banco no Neon e workerd local: folga para máquina carregada.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 300_000 });

const agora = new Date();
const alfa = fixtureOrg({
  chave: 'alfa',
  imoveis: 40,
  corretores: 2,
  status: 'variados',
  fotos: 5,
  agora,
});
const beta = fixtureOrg({ chave: 'beta', imoveis: 4, fotos: 5, agora });
const inFeed = alfa.listings.filter((l) => l.status === 'publicado' || l.status === 'reservado');
const [shortTitle, fewPhotos, ...eligible] = inFeed;
const ORIGIN = 'https://imobiliary.com.br';

const server = createTestHarness({
  root: join(import.meta.dirname, '..'),
  workers: [{ configPath: 'dist/server/wrangler.json' }],
});
let database: TestDatabase;
let login: Awaited<ReturnType<typeof connectAs>> | undefined;

const sql = (text: string, values: unknown[] = []) => database.pool.query(text, values);

beforeAll(async () => {
  database = await createTestDatabase();
  await insertFixtures(database.db, [alfa, beta]);
  await sql(`UPDATE listing SET cep = '09015000', quartos = coalesce(quartos, 1),
    banheiros = coalesce(banheiros, 1),
    descricao = 'Imóvel fictício, descrito com o tamanho que os portais pedem.'`);
  await sql(`UPDATE listing SET titulo = 'Curto' WHERE id = $1`, [shortTitle!.id]);
  await sql(`DELETE FROM listing_photo WHERE id = $1`, [`${fewPhotos!.id}-f5`]);
  login = await connectAs(database.url, 'app');
  process.env[HYPERDRIVE_VAR] = login.url;
  await server.listen();
});

afterAll(async () => {
  await server.close();
  delete process.env[HYPERDRIVE_VAR];
  await login?.close();
  await database?.drop();
});

function member(org: typeof alfa): FeedMember {
  const ids = { orgId: org.organization.id, userId: org.users[0]!.id };
  return { ...ids, noBanco: (run) => withOrg(login!.db, ids, run) };
}

async function get(token: string, host = 'imobiliary.com.br') {
  const response = await server.fetch(`http://${host}/api/v1/feeds/vrsync/${token}.xml`);
  return { status: response.status, headers: response.headers, body: await response.text() };
}

async function feedOf(token: string) {
  const response = await get(token);
  expect(response.status).toBe(200);
  return { ...response, listings: listingsOf(response.body) };
}

const codes = (listings: ReturnType<typeof listingsOf>) =>
  listings.map((listing) => textOf(listing, 'ListingID')).sort();

let token: string;

describe('token no painel', () => {
  it('cria uma vez, devolve a URL privada e relata quem ficou de fora', async () => {
    const [first, again] = [
      await feedToken(member(alfa), ORIGIN),
      await feedToken(member(alfa), ORIGIN),
    ];
    expect(FeedExport.safeParse(first).error).toBeUndefined();
    expect(first.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(again.token).toBe(first.token);
    expect(first.url).toBe(`${ORIGIN}/api/v1/feeds/vrsync/${first.token}.xml`);
    expect(first.url.length).toBeLessThanOrEqual(255);
    expect(first.ultimaGeracao).toBeNull();
    const reasons = new Map(first.foraDoFeed.map((item) => [item.listingId, item.motivo]));
    expect([...reasons.keys()].sort()).toEqual([shortTitle!.id, fewPhotos!.id].sort());
    expect(reasons.get(shortTitle!.id)).toMatch(/título/);
    expect(reasons.get(fewPhotos!.id)).toMatch(/5 fotos/);
    token = first.token;
  });
});

describe('GET /feeds/vrsync/{token}.xml', () => {
  it('entrega o XML conforme, só com publicados e reservados que o portal aceita', async () => {
    const { body, headers, listings } = await feedOf(token);
    expect(headers.get('content-type')).toBe('application/xml; charset=utf-8');
    expect(headers.get('cache-control')).toBe('private, max-age=60');
    expect(conformance(body)).toEqual([]);
    expect(eligible.length).toBeGreaterThan(10);
    expect(codes(listings)).toEqual(eligible.map((item) => item.codigo).sort());
    expect(body).not.toContain('fixture/');
    expect(textOf(listings[0], 'Details', 'Description')).toContain('CRECI-SP 000001-J');
    expect(body).not.toContain(beta.organization.id);
    expect((await feedToken(member(alfa), ORIGIN)).ultimaGeracao).not.toBeNull();
  });

  it('a coordenada só sai no nível exata; o endereço completo sai sempre', async () => {
    const { body, listings } = await feedOf(token);
    const levels = new Set(eligible.map((item) => item.nivelLocalizacao));
    expect(levels.size).toBe(3);
    for (const item of eligible) {
      const listing = listings.find((l) => textOf(l, 'ListingID') === item.codigo);
      expect(textOf(listing, 'Location', 'StreetNumber')).toBe(item.numero);
      const exact = item.nivelLocalizacao === 'exata';
      expect(textOf(listing, 'Location', 'Latitude')).toBe(
        exact ? item.geom!.lat.toFixed(7) : undefined,
      );
      if (!exact) expect(body).not.toContain(item.geom!.lat.toFixed(5));
    }
  });

  it('pausado, vendido, alugado e excluído saem no pedido seguinte', async () => {
    const [paused, sold, rented, trashed] = eligible;
    const set = (id: string, change: string) =>
      sql(`UPDATE listing SET ${change} WHERE id = $1`, [id]);
    await set(paused!.id, `status = 'pausado'`);
    await set(sold!.id, `status = 'vendido', vendido_em = now()`);
    await set(rented!.id, `status = 'alugado', vendido_em = now()`);
    await set(trashed!.id, 'excluido_em = now()');
    const left = eligible.slice(4).map((item) => item.codigo);
    expect(codes((await feedOf(token)).listings)).toEqual(left.sort());
  });

  it('token errado, malformado ou no host de outra organização: o mesmo 404', async () => {
    const wrong = `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`;
    const answers = [
      await get(wrong),
      await get('curto'),
      await get('token%20com%20espaco'),
      await get(token, `${beta.organization.slug}.imobiliary.com.br`),
    ];
    for (const answer of answers) {
      expect(answer.status).toBe(404);
      expect(answer.headers.get('cache-control')).toBe('no-store');
      expect(answer.body).toBe(answers[0]!.body);
    }
    expect((await get(token, `${alfa.organization.slug}.imobiliary.com.br`)).status).toBe(200);
  });

  it('cada organização tem o seu token e só vê os próprios imóveis', async () => {
    const other = await feedToken(member(beta), ORIGIN);
    expect(other.token).not.toBe(token);
    const { body, listings } = await feedOf(other.token);
    expect(listings).toHaveLength(beta.listings.length);
    expect(body).not.toContain(alfa.organization.id);
  });

  it('só o papel da aplicação consulta o token', async () => {
    const jobs = await connectAs(database.url, 'jobs');
    try {
      await expect(jobs.pool.query('SELECT app.org_por_feed($1)', [token])).rejects.toMatchObject({
        code: '42501',
      });
    } finally {
      await jobs.close();
    }
  });

  it('trocar o token derruba a URL antiga na hora e fica na auditoria, sem o token', async () => {
    const next = await rotateFeedToken(member(alfa), ORIGIN);
    expect(next.token).not.toBe(token);
    expect(next.ultimaGeracao).toBeNull();
    expect((await get(token)).status).toBe(404);
    expect((await get(next.token)).status).toBe(200);
    const { rows } = await sql(`SELECT acao, ator_id, alvo, dados FROM audit_log
      WHERE org_id = '${alfa.organization.id}' ORDER BY criado_em`);
    expect(rows.map((row: { acao: string }) => row.acao)).toEqual([
      'feed.criado',
      'feed.token_trocado',
    ]);
    expect(JSON.stringify(rows)).not.toContain(next.token);
    token = next.token;
  });

  it('conta suspensa: feed válido e vazio, para o portal retirar os anúncios', async () => {
    await sql(`UPDATE organization SET status_conta = 'suspensa' WHERE id = $1`, [
      alfa.organization.id,
    ]);
    const { body, listings } = await feedOf(token);
    expect(listings).toEqual([]);
    expect(conformance(body)).toEqual([]);
    const panel = await feedToken(member(alfa), ORIGIN);
    expect(panel.foraDoFeed[0]?.motivo).toMatch(/CRECI/);
  });

  it('falha ao montar vira 503, nunca um feed vazio', async () => {
    await sql(`UPDATE membership SET ativo = false WHERE org_id = $1`, [alfa.organization.id]);
    const answer = await get(token);
    expect(answer.status).toBe(503);
    expect(answer.headers.get('retry-after')).toBe('300');
    expect(answer.body).not.toContain(token);
  });
});
