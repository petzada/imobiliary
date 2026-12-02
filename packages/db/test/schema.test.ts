import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { eq, is, sql } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '../src/schema';
import { readMigrations } from '../src/migrator';
import {
  connectTestDatabase,
  withRollback,
  type TestDatabaseHandle,
  type TestTransaction,
} from '../src/testing';

const tables = Object.values(schema)
  .filter((value) => is(value, PgTable))
  .map((table) => getTableConfig(table as PgTable));

let database: TestDatabaseHandle;
beforeAll(() => {
  database = connectTestDatabase();
});
afterAll(() => database?.close());

const query = async <T extends object>(text: string) => (await database.pool.query<T>(text)).rows;

/** Executa numa transação desfeita ao final. */
const isolated = (run: (db: TestTransaction) => Promise<void>) => withRollback(database.db, run);

async function seed(db: TestTransaction, suffix = 'a') {
  const [user] = await db
    .insert(schema.user)
    .values({ nome: 'Pessoa Teste', email: `${suffix}@exemplo.test` })
    .returning();
  const [org] = await db
    .insert(schema.organization)
    .values({ nome: 'Org', slug: `org-${suffix}` })
    .returning();
  const [listing] = await db
    .insert(schema.listing)
    .values({ orgId: org!.id, responsavelId: user!.id, codigo: 'A1' })
    .returning();
  return { user: user!, org: org!, listing: listing! };
}

/** A mensagem do Postgres vem na causa do erro do Drizzle. */
const violates = (promise: PromiseLike<unknown>, constraint: string) =>
  expect(promise).rejects.toMatchObject({ cause: { constraint } });

describe('esquema', () => {
  it('tem todas as tabelas do PRD §11.1', () => {
    const expected =
      `organization user session account verification two_factor invitation membership
      domain listing listing_photo listing_nearby poi street_segment neighborhood lead lead_event visit
      location_unlock import_job import_item feed_export ai_job subscription invoice audit_log report
      municipality_coverage notification push_subscription creci_review consent privacy_request
      support_grant cep_cache geocode_cache export_job usage_daily feature_flag`.split(/\s+/);
    expect(tables.map((t) => t.name)).toEqual(expect.arrayContaining(expected));
  });

  it('bate com o banco migrado: colunas e obrigatoriedade', async () => {
    const columns = await query<{ t: string; c: string; n: string }>(
      `SELECT table_name AS t, column_name AS c, is_nullable AS n
       FROM information_schema.columns WHERE table_schema = 'public'
       AND table_name NOT IN ('spatial_ref_sys', 'geography_columns', 'geometry_columns')`,
    );
    const actual = columns.map((r) => `${r.t}.${r.c} ${r.n === 'NO' ? 'obrigatória' : 'opcional'}`);
    const declared = tables.flatMap((t) =>
      t.columns.map((c) => `${t.name}.${c.name} ${c.notNull ? 'obrigatória' : 'opcional'}`),
    );
    // Chave primária composta torna as colunas obrigatórias no banco.
    expect(actual.sort()).toEqual(declared.sort());
  });

  it('não ficou sem migração depois da última mudança no Drizzle', async () => {
    // `drizzle-kit/api` só funciona carregado como CommonJS, e os tipos dele não resolvem.
    interface Snapshot {
      id: string;
    }
    const kit = createRequire(import.meta.url)('drizzle-kit/api') as {
      generateDrizzleJson(imports: object, prevId: string): Snapshot;
      generateMigration(previous: Snapshot, current: Snapshot): Promise<string[]>;
    };
    const latest = String(readMigrations().length - 1).padStart(4, '0');
    const path = resolve(import.meta.dirname, `../migrations/meta/${latest}_snapshot.json`);
    const snapshot = JSON.parse(readFileSync(path, 'utf8')) as Snapshot;
    const current = kit.generateDrizzleJson(schema, snapshot.id);
    expect(await kit.generateMigration(snapshot, current)).toEqual([]);
  });

  it('usa SRID 4326 em toda geometria', async () => {
    const rows = await query<{ col: string; srid: number }>(
      `SELECT f_table_name || '.' || f_geometry_column AS col, srid
       FROM geometry_columns WHERE f_table_schema = 'public' ORDER BY 1`,
    );
    expect(rows.map((r) => r.col)).toEqual([
      'listing.geom',
      'listing.geom_publica',
      'neighborhood.geom',
      'poi.geom',
      'street_segment.geom',
    ]);
    expect(rows.every((r) => r.srid === 4326)).toBe(true);
  });

  it('tem os índices do PRD §11.2', async () => {
    const rows = await query<{ def: string }>(
      `SELECT indexdef AS def FROM pg_indexes WHERE schemaname = 'public'`,
    );
    const all = rows.map((r) => r.def.replaceAll('public.', '').replaceAll('"', ''));
    for (const expected of [
      'ON listing USING gist (geom)',
      'ON listing USING gist (geom_publica)',
      'ON poi USING gist (geom)',
      'ON neighborhood USING gist (geom)',
      'ON listing USING btree (org_id, status, finalidade, tipo, preco)',
      'ON listing USING gin (busca)',
      'ON listing USING gin (f_unaccent(bairro) gin_trgm_ops)',
      'ON listing USING gin (f_unaccent(rua) gin_trgm_ops)',
    ]) {
      expect(
        all.some((def) => def.includes(expected)),
        expected,
      ).toBe(true);
    }
  });

  it('grava e lê pontos em 4326', () =>
    isolated(async (db) => {
      const { listing } = await seed(db);
      const point = { lon: -46.5322, lat: -23.6639 };
      const [saved] = await db
        .update(schema.listing)
        .set({ geom: point, preco: 350000.5, caracteristicas: ['varanda'] })
        .where(eq(schema.listing.id, listing.id))
        .returning({
          geom: schema.listing.geom,
          preco: schema.listing.preco,
          srid: sql<number>`ST_SRID(${schema.listing.geom})`,
        });
      expect(saved).toEqual({ geom: point, preco: 350000.5, srid: 4326 });
    }));

  it('busca sem acento e deixa a rua fora do texto pesquisável', () =>
    isolated(async (db) => {
      const { listing } = await seed(db);
      await db
        .update(schema.listing)
        .set({ titulo: 'Apartamento amplo', bairro: 'Jardim São Caetano', rua: 'Rua Figueiras' })
        .where(eq(schema.listing.id, listing.id));
      const search = (term: string) =>
        db
          .select({ id: schema.listing.id })
          .from(schema.listing)
          .where(
            sql`${schema.listing.busca} @@ plainto_tsquery('portuguese', public.f_unaccent(${term}))`,
          );
      expect(await search('sao caetano')).toHaveLength(1);
      expect(await search('apartamentos')).toHaveLength(1);
      expect(await search('figueiras')).toHaveLength(0);
    }));

  it('impede que um registro filho aponte para o imóvel de outra organização', () =>
    isolated(async (db) => {
      const a = await seed(db, 'a');
      const b = await seed(db, 'b');
      await violates(
        db
          .insert(schema.listingPhoto)
          .values({ orgId: b.org.id, listingId: a.listing.id, r2Key: 'x' }),
        'listing_photo_listing_fk',
      );
    }));

  it('não apaga imóvel com lead ou prova de desbloqueio', () =>
    isolated(async (db) => {
      const { org, listing } = await seed(db);
      const ids = { orgId: org.id, listingId: listing.id };
      const [lead] = await db
        .insert(schema.lead)
        .values({ ...ids, origem: 'localizacao' })
        .returning();
      await db.insert(schema.locationUnlock).values({ ...ids, leadId: lead!.id, sessaoHash: 'h' });
      await expect(
        db.delete(schema.listing).where(eq(schema.listing.id, listing.id)),
      ).rejects.toMatchObject({ cause: { code: '23503' } });
    }));

  it('apaga a organização com imóveis e leads', () =>
    isolated(async (db) => {
      const { org, listing } = await seed(db);
      await db
        .insert(schema.lead)
        .values({ orgId: org.id, listingId: listing.id, origem: 'whatsapp' });
      await db.delete(schema.organization).where(eq(schema.organization.id, org.id));
      expect(await db.select().from(schema.lead)).toEqual([]);
    }));

  it('entrega as entidades como os contratos esperam', () =>
    isolated(async (db) => {
      const { org, listing } = await seed(db);
      expect(listing).toMatchObject({
        slug: 'imovel',
        status: 'rascunho',
        nivelLocalizacao: 'aproximada',
      });
      const [lead] = await db
        .insert(schema.lead)
        .values({ orgId: org.id, listingId: listing.id, origem: 'visita' })
        .returning();
      expect(lead).toMatchObject({ utm: {}, status: 'novo', consentimentoMarketing: false });
      const [visit] = await db
        .insert(schema.visit)
        .values({
          orgId: org.id,
          listingId: listing.id,
          leadId: lead!.id,
          data: '2026-12-02',
          periodo: 'tarde',
          horario: '14:30',
        })
        .returning();
      expect(visit).toMatchObject({ data: '2026-12-02', horario: '14:30', status: 'solicitada' });
      // O maior valor aceito pelos contratos cabe nas colunas.
      const [big] = await db
        .update(schema.listing)
        .set({ preco: 1e12, areaTotal: 1e9 })
        .where(eq(schema.listing.id, listing.id))
        .returning({ preco: schema.listing.preco, areaTotal: schema.listing.areaTotal });
      expect(big).toEqual({ preco: 1e12, areaTotal: 1e9 });
    }));

  it('recusa código com hífen e origem de importação pela metade', () =>
    isolated(async (db) => {
      const { listing } = await seed(db);
      const update = (values: Partial<typeof schema.listing.$inferInsert>) =>
        db.transaction((tx) =>
          tx.update(schema.listing).set(values).where(eq(schema.listing.id, listing.id)),
        );
      await violates(update({ codigo: 'A-1' }), 'listing_codigo_formato');
      await violates(update({ importFonte: 'xml' }), 'listing_origem_import_completa');
    }));

  it('preserva denúncia e custo de IA quando um imóvel sem contato é apagado', () =>
    isolated(async (db) => {
      const { org, listing } = await seed(db);
      const ids = { orgId: org.id, listingId: listing.id };
      await db.insert(schema.report).values({ ...ids, motivo: 'indisponivel' });
      await db.insert(schema.aiJob).values({ ...ids, tipo: 'texto', modelo: 'teste' });
      await db.delete(schema.listing).where(eq(schema.listing.id, listing.id));
      for (const table of [schema.report, schema.aiJob]) {
        const rows = await db
          .select({ orgId: table.orgId, listingId: table.listingId })
          .from(table);
        expect(rows).toEqual([{ orgId: org.id, listingId: null }]);
      }
    }));

  it('soma o uso diário sem imóvel numa única linha', () =>
    isolated(async (db) => {
      const { org } = await seed(db);
      for (let i = 0; i < 2; i++) {
        await db
          .insert(schema.usageDaily)
          .values({ orgId: org.id, dia: '2026-12-02', evento: 'vitrine_view', total: 1 })
          .onConflictDoUpdate({
            target: [
              schema.usageDaily.orgId,
              schema.usageDaily.listingId,
              schema.usageDaily.dia,
              schema.usageDaily.evento,
            ],
            set: { total: sql`${schema.usageDaily.total} + 1` },
          });
      }
      expect(await db.select({ total: schema.usageDaily.total }).from(schema.usageDaily)).toEqual([
        { total: 2 },
      ]);
    }));

  it('recusa preço zero', () =>
    isolated(async (db) => {
      const { listing } = await seed(db);
      await violates(
        db.update(schema.listing).set({ preco: 0 }).where(eq(schema.listing.id, listing.id)),
        'listing_preco_positivo',
      );
    }));

  it('recusa coordenada fora do intervalo sem repetir o valor na mensagem', () =>
    isolated(async (db) => {
      const { listing } = await seed(db);
      expect(() =>
        db
          .update(schema.listing)
          .set({ geom: { lon: -460, lat: -23.66 } })
          .toSQL(),
      ).toThrow(/^Coordenada inválida\.$/);
      expect(listing.geom).toBeNull();
    }));
});
