// Vitrine pública de ponta a ponta no workerd: app construído, Worker de jobs, filas e Cache API
// locais e um banco temporário, lido pelo login do papel da aplicação (E07-09).
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fixtureOrg } from '@imobiliary/db/fixtures';
import { insertFixtures } from '@imobiliary/db/fixtures/insert';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import {
  ListingFeatureCollection,
  ListingPublic,
  queueMessage,
  type QueueEventName,
  type QueuePayload,
} from '@imobiliary/shared/contracts';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HYPERDRIVE_VAR } from '../../../scripts/local-env.mjs';

// Banco no Neon e workerd local: folga para máquina carregada.
vi.setConfig({ testTimeout: 180_000, hookTimeout: 300_000 });

const server = createTestHarness({
  root: join(import.meta.dirname, '..', '..'),
  workers: [
    { configPath: 'web/dist/server/wrangler.json' },
    { configPath: 'jobs/wrangler.jsonc', env: 'dev' },
  ],
});

const alfa = fixtureOrg({
  chave: 'alfa',
  imoveis: 40,
  corretores: 2,
  status: 'variados',
  fotos: 2,
  agora: new Date(),
});
const beta = fixtureOrg({ chave: 'beta', imoveis: 6, agora: new Date() });
const isPublic = ({ status }: { status: string }) => status !== 'rascunho' && status !== 'pausado';
const visible = alfa.listings.filter(isPublic);

let database: TestDatabase;
let login: Awaited<ReturnType<typeof connectAs>> | undefined;

beforeAll(async () => {
  database = await createTestDatabase();
  await insertFixtures(database.db, [alfa, beta]);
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

const PORTFOLIO = '/api/v1/vitrine/listings.geojson';
const detail = (id: string) => `/api/v1/listings/${id}`;

async function get(path: string, org = 'alfa', headers?: Record<string, string>) {
  const response = await server.fetch(`http://${org}-exemplo.imobiliary.com.br${path}`, {
    headers,
  });
  const text = await response.text();
  return {
    status: response.status,
    cache: response.headers.get('x-vitrine-cache'),
    headers: response.headers,
    text,
    json: JSON.parse(text) as unknown,
  };
}

const portfolio = async (query = '', org = 'alfa') => {
  const result = await get(`${PORTFOLIO}${query}`, org);
  expect(result.status).toBe(200);
  const { features } = ListingFeatureCollection.parse(result.json);
  return { ...result, cards: features.map((feature) => feature.properties) };
};

/** Publica como o painel fará: pela fila do app, consumida pelo Worker de jobs. */
async function publish<E extends QueueEventName>(event: E, dados: QueuePayload<E>) {
  const env = await server.getWorker<Record<string, Queue>>('imobiliary-web-dev').getEnv();
  const message = queueMessage<E>(event, dados as never, {
    id: crypto.randomUUID(),
    ocorridoEm: new Date().toISOString(),
  });
  await env[`QUEUE_${event.replace('.', '_').toUpperCase()}`]!.send(message);
}

const rename = (id: string, titulo: string) =>
  database.pool.query('UPDATE listing SET titulo = $2 WHERE id = $1', [id, titulo]);

/** Tempo até a vitrine mostrar `titulo`, em ms. */
async function visibleAfter(path: string, titulo: string) {
  const start = performance.now();
  await vi.waitFor(async () => expect((await get(path)).text).toContain(titulo), {
    timeout: 30_000,
    interval: 250,
  });
  return performance.now() - start;
}

/** A tela da vitrine (`/`), como o navegador a recebe. */
async function screen(org = 'alfa') {
  const response = await server.fetch(`http://${org}-exemplo.imobiliary.com.br/`);
  const html = await response.text();
  const [header = ''] = /<header[^>]*data-legal="cabecalho"[^]*?<\/header>/.exec(html) ?? [];
  return { status: response.status, html, header: header.replace(/<[^>]+>/g, ' ') };
}

describe('tela da vitrine', () => {
  it('o cabeçalho vem do banco: nome e CRECI da conta, sem selo de exemplo (RF-03)', async () => {
    const { organization } = alfa;
    const { status, html, header } = await screen();
    expect(status).toBe(200);
    expect(header).toContain(organization.nomeVitrine);
    expect(header).toContain(
      `CRECI-${organization.creci.uf} ${organization.creci.numero}-${organization.creci.tipo}`,
    );
    expect(header).not.toMatch(/\bExemplo\b\s*$/);
    expect(html.match(/data-legal="anuncio"/g)).toHaveLength(visible.length);
    expect(html).toContain(`<title>${organization.nomeVitrine}</title>`);
    // Nada de quem não aparece na vitrine: e-mail e telefone dos corretores ficam no banco.
    for (const user of alfa.users) {
      expect(html).not.toContain(user.email);
      expect(html).not.toContain(user.telefone);
    }
  });

  it('cada organização vê o próprio cabeçalho, também com o cache quente', async () => {
    for (let i = 0; i < 2; i++) {
      expect((await screen('alfa')).header).toContain(alfa.organization.nomeVitrine);
      const other = await screen('beta');
      expect(other.header).toContain(beta.organization.nomeVitrine);
      expect(other.header).not.toContain(alfa.organization.nomeVitrine);
    }
  });

  it('sem CRECI aprovado não há vitrine pública: 404 (RF-01)', async () => {
    await database.pool.query(
      `UPDATE organization SET creci_validado_em = NULL WHERE id = 'fix-beta'`,
    );
    try {
      await publish('listing.changed', { orgId: 'fix-beta', listingId: beta.listings[0]!.id });
      await vi.waitFor(async () => expect((await screen('beta')).status).toBe(404), {
        timeout: 30_000,
        interval: 250,
      });
    } finally {
      await database.pool.query(
        `UPDATE organization SET creci_validado_em = now() WHERE id = 'fix-beta'`,
      );
      await publish('listing.changed', { orgId: 'fix-beta', listingId: beta.listings[0]!.id });
      await vi.waitFor(async () => expect((await screen('beta')).status).toBe(200), {
        timeout: 30_000,
        interval: 250,
      });
    }
  });
});

describe('leitura pública', () => {
  it('a carteira traz só o que a vitrine mostra, no contrato', async () => {
    const { cards, headers } = await portfolio();
    expect(cards.map((card) => card.id).sort()).toEqual(visible.map((item) => item.id).sort());
    expect(headers.get('content-type')).toBe('application/geo+json; charset=utf-8');
    for (const card of cards) {
      const gone = card.status === 'vendido' || card.status === 'alugado';
      expect(card.preco === null).toBe(gone);
      expect(card.capa?.urls.w320).toBe(`/fotos/${card.id}-f1-320.webp`);
    }
    expect(JSON.stringify(cards)).not.toContain('fixture/');
  });

  it('filtra e ordena no banco', async () => {
    const { cards } = await portfolio('?finalidade=venda&quartos=2&ordem=preco_asc');
    const expected = visible.filter(
      (item) => item.finalidade === 'venda' && (item.quartos ?? 0) >= 2,
    );
    expect(cards.map((card) => card.id).sort()).toEqual(expected.map((item) => item.id).sort());
    const prices = cards.flatMap((card) => (card.preco === null ? [] : [card.preco]));
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    const filtered = await portfolio('?preco_min=1&tipo=apartamento&area=40&ordem=area_desc');
    expect(filtered.cards.every((card) => card.tipo === 'apartamento' && card.preco)).toBe(true);
  });

  it('a ficha traz fotos, corretor com CRECI e imobiliária', async () => {
    const item = visible[0]!;
    const result = await get(detail(item.id));
    expect(result.status).toBe(200);
    const listing = ListingPublic.parse(result.json);
    expect(listing.fotos).toHaveLength(2);
    expect(listing.corretor.creci.tipo).toBe('F');
    expect(listing.imobiliaria?.creci.tipo).toBe('J');
  });

  it('rascunho, pausado e inexistente são 404, sem cache', async () => {
    const hidden = alfa.listings.find((item) => !isPublic(item))!;
    for (const id of [hidden.id, 'nao-existe']) {
      const result = await get(detail(id));
      expect(result).toMatchObject({ status: 404, json: { code: 'nao_encontrado' } });
      expect(result.headers.get('cache-control')).toBe('no-store');
    }
  });

  it('nenhuma resposta tem coordenada exata, número ou prédio em rua ou aproximada (RNF-20)', async () => {
    await database.pool.query(`
      UPDATE listing SET numero = 'NUM-SEGREDO', complemento = 'Bloco SEGREDO', cep = 'CEP-SEGREDO',
        rua = rua || ', 98765' WHERE org_id = 'fix-alfa'`);
    await publish('listing.changed', { orgId: 'fix-alfa', listingId: visible[0]!.id });
    await vi.waitFor(async () => expect((await get(PORTFOLIO)).cache).toBe('MISS'), {
      timeout: 30_000,
      interval: 250,
    });
    const exact = await database.pool.query<{
      id: string;
      lat: number;
      lon: number;
      nivel: string;
    }>(
      `SELECT id, ST_Y(geom) AS lat, ST_X(geom) AS lon, nivel_localizacao AS nivel
         FROM listing WHERE org_id = 'fix-alfa'`,
    );
    const all = await portfolio();
    const sheets = await Promise.all(visible.slice(0, 20).map((item) => get(detail(item.id))));
    const texts = [all.text, ...sheets.map((sheet) => sheet.text)].join('\n');
    expect(texts).not.toMatch(/SEGREDO|\(Exemplo\), 98765|"geom[A-Z"_]|"cep"|"complemento"/);

    // A tela leva os mesmos dados no HTML (lista e dados da hidratação): vale a mesma regra.
    const html = (await screen()).html;
    expect(html).toContain('data-legal="anuncio"');
    expect(html).not.toMatch(/SEGREDO|98765|geom|complemento/);

    const hidden = exact.rows.filter((row) => row.nivel !== 'exata');
    expect(new Set(hidden.map((row) => row.nivel))).toEqual(new Set(['rua', 'aproximada']));
    for (const { id, lat, lon } of hidden) {
      expect(texts).not.toContain(`"lat":${lat},"lon":${lon}`);
      expect(texts).not.toContain(`[${lon},${lat}]`);
      expect(html).not.toContain(String(lat));
      expect(html).not.toContain(String(lon));
      const card = all.cards.find((item) => item.id === id);
      if (!card) continue;
      const north = (card.localizacao.ponto.lat - lat) * 111_000;
      const east = (card.localizacao.ponto.lon - lon) * 101_900;
      expect(Math.hypot(north, east)).toBeGreaterThanOrEqual(59);
      expect(card.localizacao).not.toHaveProperty('buildingRef');
      if (card.localizacao.nivel === 'aproximada') {
        expect(card.localizacao).not.toHaveProperty('rua');
      }
    }
  });
});

describe('cache de edge', () => {
  it('uma organização nunca recebe o cache de outra', async () => {
    const own = visible[1]!;
    await portfolio('?ordem=preco_desc');
    expect((await portfolio('?ordem=preco_desc')).cache).toBe('HIT');
    await get(detail(own.id));
    expect((await get(detail(own.id))).cache).toBe('HIT');

    const other = await portfolio('?ordem=preco_desc', 'beta');
    expect(other.cache).toBe('MISS');
    expect(other.cards.map((card) => card.id).every((id) => id.startsWith('fix-beta'))).toBe(true);
    expect((await get(detail(own.id), 'beta')).status).toBe(404);
  });

  it('pedido com cookie ou credencial não lê nem grava o cache', async () => {
    const path = `${PORTFOLIO}?vagas=1`;
    const identified: Record<string, string>[] = [
      { cookie: 'sessao=abc' },
      { authorization: 'Bearer abc' },
    ];
    for (const headers of identified) {
      const result = await get(path, 'alfa', headers);
      expect(result.cache).toBe('BYPASS');
      expect(result.headers.get('cache-control')).toBe('private, no-store');
    }
    expect((await get(path)).cache).toBe('MISS');
    expect((await get(path, 'alfa', { cookie: 'sessao=abc' })).cache).toBe('BYPASS');
  });

  it('acerto não consulta o banco; listing.changed mostra a alteração em menos de 30 s', async () => {
    const item = visible[2]!;
    await portfolio();
    await get(detail(item.id));
    await portfolio('', 'beta');
    await rename(item.id, 'Título alterado no painel');
    for (const path of [PORTFOLIO, detail(item.id)]) {
      const stale = await get(path);
      expect(stale.cache).toBe('HIT');
      expect(stale.text).not.toContain('Título alterado no painel');
    }

    await publish('listing.changed', { orgId: 'fix-alfa', listingId: item.id });
    const elapsed = await visibleAfter(PORTFOLIO, 'Título alterado no painel');
    expect(elapsed).toBeLessThan(30_000);
    expect((await get(detail(item.id))).text).toContain('Título alterado no painel');
    // A outra vitrine continua no cache dela.
    expect((await portfolio('', 'beta')).cache).toBe('HIT');
    console.info(`alteração visível em ${Math.round(elapsed)} ms`);
  });

  it('listing.published e coverage.published também invalidam', async () => {
    const item = visible[3]!;
    await portfolio();
    await rename(item.id, 'Título da republicação');
    const codigoIbge = item.codigoIbge!;
    await publish('listing.published', { orgId: 'fix-alfa', listingId: item.id, codigoIbge });
    await visibleAfter(PORTFOLIO, 'Título da republicação');

    await portfolio('', 'beta');
    await publish('coverage.published', { codigoIbge, status: 'publicado', versao: 'v1' });
    await vi.waitFor(async () => expect((await get(PORTFOLIO, 'beta')).cache).toBe('MISS'), {
      timeout: 30_000,
      interval: 250,
    });
  });

  it('carteira em cache responde com p95 abaixo de 80 ms', async () => {
    await portfolio();
    const times: number[] = [];
    for (let i = 0; i < 100; i++) {
      const start = performance.now();
      expect((await get(PORTFOLIO)).cache).toBe('HIT');
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    console.info(
      `carteira em cache: p50 ${times[49]!.toFixed(1)} ms, p95 ${times[94]!.toFixed(1)} ms`,
    );
    expect(times[94]).toBeLessThan(80);
  });

  it('conta suspensa não mostra imóveis depois do purge', async () => {
    await database.pool.query(
      "UPDATE organization SET status_conta = 'suspensa' WHERE id = 'fix-beta'",
    );
    await publish('listing.changed', { orgId: 'fix-beta', listingId: beta.listings[0]!.id });
    await vi.waitFor(async () => expect((await portfolio('', 'beta')).cards).toEqual([]), {
      timeout: 30_000,
      interval: 250,
    });
    expect((await get(detail(beta.listings[0]!.id), 'beta')).status).toBe(404);
  });
});
