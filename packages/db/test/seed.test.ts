// `pnpm db:seed` (E02-05): recria a vitrine do protótipo, é idempotente e recusa produção.
import { demoExactPoint, demoListings } from '@imobiliary/shared/stubs';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withPublicHost } from '../src';
import { abcFixture } from '../src/fixtures';
import { insertFixtures, removeFixtures } from '../src/fixtures/insert';
import * as schema from '../src/schema';
import { MemoryStorage, productionSignals, seedDatabase } from '../src/seed';
import { connectAs, createTestDatabase, type TestDatabase } from '../src/testing';
import { seedOrg, type SeededOrg } from './fixtures';

const DEMO_HOST = 'marina-toledo.imobiliary.com.br';
const COUNTED = [
  'organization',
  'user',
  'membership',
  'listing',
  'listing_photo',
  'listing_nearby',
  'lead',
  'lead_event',
  'visit',
  'location_unlock',
  'consent',
  'street_segment',
  'poi',
  'neighborhood',
];

let owner: TestDatabase;
let app: Awaited<ReturnType<typeof connectAs>>;
let other: SeededOrg;
const storage = new MemoryStorage();
const seed = () => seedDatabase(owner.url, { storage, env: {} });

async function counts() {
  const result: Record<string, number> = {};
  for (const table of COUNTED) {
    const { rows } = await owner.db.execute<{ total: number }>(
      sql`SELECT count(*)::int AS total FROM ${sql.identifier(table)}`,
    );
    result[table] = rows[0]!.total;
  }
  return result;
}

const publicListings = (host: string) =>
  withPublicHost(app.db, host, (tx) => tx.select().from(schema.listingPublic));

let first: Record<string, number>;
let durationMs: number;
let points: unknown;

const publicPoints = async () => {
  const rows = await publicListings(DEMO_HOST);
  return rows!.map((row) => [row.id, row.geomPublica]).sort();
};

beforeAll(async () => {
  owner = await createTestDatabase();
  app = await connectAs(owner.url, 'app');
  // Uma organização que não é do seed precisa sobreviver a ele.
  other = await seedOrg(owner.db, 'outra');
  await seed();
  first = await counts();
  points = await publicPoints();
  const started = Date.now();
  await seed();
  durationMs = Date.now() - started;
});

afterAll(async () => {
  await app?.close();
  await owner?.drop();
});

describe('seed', () => {
  it('roda de novo em menos de 1 min, sem duplicar nem mover o ponto publicado', async () => {
    expect(durationMs).toBeLessThan(60_000);
    expect(await counts()).toEqual(first);
    expect(await publicPoints()).toEqual(points);
    expect(first.listing).toBe(1 + 8 + 200);
    expect(first.street_segment).toBeGreaterThan(1_000);
    expect(first.neighborhood).toBeGreaterThan(10);
    const kept = await owner.db
      .select()
      .from(schema.lead)
      .where(eq(schema.lead.orgId, other.orgId));
    expect(kept).toHaveLength(1);
  });

  it('a vitrine pública tem os 8 imóveis dos stubs, com os mesmos ids e slugs', async () => {
    const rows = (await publicListings(DEMO_HOST))!;
    expect(rows.map((row) => `${row.id} ${row.codigo} ${row.slug} ${row.status}`).sort()).toEqual(
      demoListings.map((l) => `${l.id} ${l.codigo} ${l.slug} ${l.status}`).sort(),
    );
    for (const stub of demoListings) {
      const row = rows.find((item) => item.id === stub.id)!;
      const { localizacao } = stub;
      expect(row.nivelLocalizacao).toBe(localizacao.nivel);
      expect(row.bairro).toBe(localizacao.bairro);
      expect(row.rua).toBe(localizacao.nivel === 'aproximada' ? null : localizacao.rua);
      expect(row.preco).toBe(stub.preco);
      const exact = demoExactPoint(stub.id)!;
      if (localizacao.nivel === 'exata') {
        expect(row.geomPublica).toEqual(exact);
        continue;
      }
      const { lat, lon } = row.geomPublica;
      const metros = Math.hypot((lat - exact.lat) * 111_319, (lon - exact.lon) * 101_963);
      if (localizacao.nivel === 'rua') {
        // Sai das ruas, sem segredo: o stub publica o mesmo ponto que o banco.
        expect(lat).toBeCloseTo(localizacao.ponto.lat, 6);
        expect(lon).toBeCloseTo(localizacao.ponto.lon, 6);
        expect(metros).toBeGreaterThanOrEqual(60);
      } else {
        expect(metros).toBeGreaterThan(150);
        expect(metros).toBeLessThan(400);
      }
    }
  });

  it('o nível "rua" cai num trecho da própria rua', async () => {
    const { rows } = await owner.db.execute<{ id: string; na_rua: boolean }>(sql`
      SELECT l.id, EXISTS (
        SELECT 1 FROM street_segment s
        WHERE s.nome = l.rua AND ST_DWithin(s.geom::geography, l.geom_publica::geography, 1)
      ) AS na_rua
      FROM listing l WHERE l.org_id = 'org-demo' AND l.nivel_localizacao = 'rua' ORDER BY l.id`);
    expect(rows).toEqual([
      { id: 'a3', na_rua: true },
      { id: 'h2', na_rua: true },
    ]);
  });

  it('grava as fotos no armazenamento, nas chaves do banco', async () => {
    const photos = await owner.db
      .select()
      .from(schema.listingPhoto)
      .where(eq(schema.listingPhoto.orgId, 'org-demo'));
    expect(photos).toHaveLength(demoListings.flatMap((l) => l.fotos).length);
    expect([...storage.objects.keys()].sort()).toEqual(photos.map((p) => p.r2Key).sort());
    for (const photo of photos) {
      expect(storage.objects.get(photo.r2Key)!.body.byteLength).toBe(photo.bytes);
    }
  });

  it('calcula o entorno com os pontos de Santo André', async () => {
    const { rows } = await owner.db.execute<{ nome: string; distancia_m: number }>(sql`
      SELECT p.nome, n.distancia_m FROM listing_nearby n JOIN poi p ON p.id = n.poi_id
      WHERE n.listing_id = 'a2' AND n.categoria = 'parque'`);
    expect(rows[0]!.nome).toBe('Parque Celso Daniel');
    expect(rows[0]!.distancia_m).toBeLessThan(500);
  });

  it('as fixtures de 200 e 2.000 imóveis entram no banco e saem sem deixar resto', async () => {
    const before = await counts();
    await insertFixtures(owner.db, [abcFixture(200), abcFixture(2000)]);
    expect(await publicListings('abc-200-exemplo.imobiliary.com.br')).toHaveLength(200);
    expect(await publicListings('abc-2000-exemplo.imobiliary.com.br')).toHaveLength(2000);
    await removeFixtures(owner.db);
    const after = await counts();
    // A limpeza leva também a imobiliária do seed (id `fix-…`), não a demonstração nem a outra.
    expect(after.organization).toBe(before.organization! - 1);
    expect(after.listing).toBe(1 + 8);
    expect(after.user).toBe(2);
  });
});

describe('trava de produção', () => {
  const url = 'postgres://dono:senha-secreta@ep-x.aws.neon.tech/neondb';

  it('olha o ambiente e o nome do banco e do servidor, sem repetir a senha', () => {
    expect(productionSignals(url, { NODE_ENV: 'test' })).toEqual([]);
    expect(productionSignals(url, { NODE_ENV: 'production' })).toHaveLength(1);
    expect(productionSignals(url.replace('neondb', 'imobiliary_prod'), {})).toHaveLength(1);
    expect(productionSignals(url.replace('ep-x', 'db-production'), {})).toHaveLength(1);
    expect(productionSignals(url.replace('neondb', 'produtos'), {})).toEqual([]);
    expect(productionSignals(url, { APP_ENV: 'prod' }).join()).not.toContain('senha-secreta');
  });

  it('recusa um banco com conta de verdade, sem tocar em nada', async () => {
    await owner.db
      .insert(schema.user)
      .values({ nome: 'Alguém', email: 'alguem@dominio-real.com.br' });
    const before = await counts();
    await expect(seed()).rejects.toThrow(/parece de produção.*1 conta/);
    expect(await counts()).toEqual(before);
  });

  it('recusa pelo ambiente antes de conectar', async () => {
    await expect(
      seedDatabase('postgres://u:p@127.0.0.1:1/x', { storage, env: { AMBIENTE: 'producao' } }),
    ).rejects.toThrow(/AMBIENTE/);
  });
});
