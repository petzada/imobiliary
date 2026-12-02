/// <reference types="node" />
// `pnpm db:seed` (E02-05): recria os dados de demonstração. Roda como dono do banco, como as
// migrações; só apaga o que é dele (a organização de demonstração, as fixtures e a geografia M0).
import { sql } from 'drizzle-orm';
import { Client } from 'pg';
import type { Transaction } from '../access';
import { createDatabase } from '../client';
import { directConnectionString } from '../env';
import { brokerageFixture } from '../fixtures/abc';
import { chunks, insertFixtures, removeFixtures } from '../fixtures/insert';
import { migrateUp } from '../migrator';
import * as schema from '../schema';
import { demoFixture, type DemoPhotoFile } from './demo';
import { productionDataSignals, productionSignals, refuseProduction } from './guard';
import { GEO_VERSION, readPrototypeGeo, readPrototypePhoto } from './prototype';
import type { ObjectStorage } from './storage';

export interface SeedOptions {
  storage: ObjectStorage;
  /** Referência das datas relativas. */
  agora?: Date;
  /** Tamanho da carteira da imobiliária de 3 corretores (2.000 para testar o mapa). */
  imoveisImobiliaria?: number;
  env?: Record<string, string | undefined>;
}

async function withClient<T>(connectionString: string, run: (client: Client) => Promise<T>) {
  const client = new Client({ connectionString: directConnectionString(connectionString) });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

async function uploadPhotos(storage: ObjectStorage, files: DemoPhotoFile[]) {
  const sizes = new Map<string, number>();
  for (const { r2Key, arquivo } of files) {
    const body = readPrototypePhoto(arquivo);
    await storage.put(r2Key, body, { contentType: 'image/jpeg' });
    sizes.set(r2Key, body.byteLength);
  }
  return sizes;
}

/** Entra antes dos imóveis: o ponto do nível "rua" é calculado a partir dos trechos. */
async function replaceGeography(tx: Transaction) {
  const geo = readPrototypeGeo();
  const { streetSegment, poi, neighborhood } = schema;
  for (const table of [streetSegment, poi, neighborhood]) {
    await tx.delete(table).where(sql`${table.versao} = ${GEO_VERSION}`);
  }
  for (const rows of chunks(geo.streets)) await tx.insert(streetSegment).values(rows);
  await tx.insert(poi).values(geo.pois);
  await tx.insert(neighborhood).values(geo.neighborhoods);
  return { ruas: geo.streets.length, pontos: geo.pois.length, bairros: geo.neighborhoods.length };
}

/** Mais próximo de cada categoria, a partir do ponto exato (§11.2). O E07-04 recalcula. */
const nearby = (orgId: string) => sql`
  INSERT INTO listing_nearby (org_id, listing_id, categoria, poi_id, distancia_m, versao_poi)
  SELECT l.org_id, l.id, n.categoria, n.id, round(n.metros)::int, ${GEO_VERSION}
  FROM listing l CROSS JOIN LATERAL (
    SELECT DISTINCT ON (p.categoria) p.categoria, p.id,
      ST_Distance(p.geom::geography, l.geom::geography) AS metros
    FROM poi p WHERE p.versao = ${GEO_VERSION}
    ORDER BY p.categoria, metros, p.id
  ) n
  WHERE l.org_id = ${orgId}`;

export async function seedDatabase(
  connectionString: string,
  { storage, agora = new Date(), imoveisImobiliaria = 200, env = process.env }: SeedOptions,
) {
  // Antes de qualquer escrita, inclusive das migrações.
  refuseProduction(productionSignals(connectionString, env));
  refuseProduction(await withClient(connectionString, productionDataSignals));
  await migrateUp(connectionString);

  const demo = demoFixture(agora);
  const brokerage = brokerageFixture({ imoveis: imoveisImobiliaria, agora });
  // Arquivos primeiro: se o armazenamento falhar, o banco fica como estava. As chaves são fixas.
  const sizes = await uploadPhotos(storage, demo.files);
  demo.org.photos = demo.org.photos.map((p) => ({ ...p, bytes: sizes.get(p.r2Key)! }));

  return withClient(connectionString, (client) =>
    createDatabase(client).transaction(async (tx) => {
      // Duas execuções ao mesmo tempo no mesmo banco se alternam.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('imobiliary:seed'))`);
      await removeFixtures(tx, [demo.org.organization.id]);
      const geografia = await replaceGeography(tx);
      const inserted = await insertFixtures(tx, [demo.org, brokerage]);
      await tx.insert(schema.locationUnlock).values(demo.unlocks);
      await tx.insert(schema.consent).values(demo.consents);
      await tx.execute(nearby(demo.org.organization.id));
      return {
        ...inserted,
        ...geografia,
        fotos: sizes.size,
        vitrines: [demo.org.organization.slug, brokerage.organization.slug],
      };
    }),
  );
}
