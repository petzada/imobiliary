// Carga do entorno do pipeline (E04-05), com o papel de jobs.
import { QueueMessage } from '@imobiliary/shared/contracts';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadMapData, parseMapData, type MapData, type PoiUpdated } from '../src/map-data';
import * as schema from '../src/schema';
import { connectAs, createTestDatabase, type TestDatabase } from '../src/testing';
import { seedOrg, type SeededOrg } from './fixtures';

const CODE = '3547809';
const EXACT = { lon: -46.531234, lat: -23.663456 };
const MIDDLE = { lon: -46.53, lat: -23.6629 };

const station = { id: 'osm-n1', categoria: 'estacao', nome: 'Estação', lon: -46.532, lat: -23.66 };
const school = { id: 'osm-w2', categoria: 'escola', nome: 'Escola', lon: -46.533, lat: -23.661 };

const dataset = (version: string, pois: MapData['pois']): MapData => ({
  codigoIbge: CODE,
  cidade: 'Santo André',
  versoes: { pois: version, ruas: 'ruas-1', bairros: 'bairros-1' },
  pois,
  ruas: [
    {
      id: `osm-${CODE}-w10-0.0`,
      nome: 'Rua das Figueiras',
      classe: 'residential',
      linha: [
        [-46.532, -23.6629],
        [-46.528, -23.6629],
      ],
    },
  ],
  bairros: [
    { id: `osm-${CODE}-n20`, nome: 'Jardim', geom: 'POINT (-46.531 -23.662)' },
    {
      id: `osm-${CODE}-w21`,
      nome: 'Centro',
      geom: 'MULTIPOLYGON (((-46.54 -23.66, -46.53 -23.66, -46.53 -23.65, -46.54 -23.66)))',
    },
  ],
});
const first = dataset('2026-12-aaa', [station, school] as MapData['pois']);
const second = dataset('2027-01-bbb', [
  { ...station, nome: 'Estação Prefeito' },
] as MapData['pois']);

let owner: TestDatabase;
let jobs: Awaited<ReturnType<typeof connectAs>>;
let org: SeededOrg;
let listingId: string;
const sent: PoiUpdated[] = [];
const publish = (message: PoiUpdated) => Promise.resolve(void sent.push(message));
const load = (data: MapData, republish = false) =>
  loadMapData(jobs.db, [parseMapData(structuredClone(data))], { publish, republish });

const published = async () => {
  const [row] = await owner.db
    .select({ ponto: schema.listing.geomPublica, alterado: schema.listing.atualizadoEm })
    .from(schema.listing)
    .where(eq(schema.listing.id, listingId));
  return row!;
};
const ids = async (table: 'poi' | 'street_segment' | 'neighborhood') => {
  const { rows } = await owner.db.execute<{ id: string }>(
    sql`SELECT id FROM ${sql.identifier(table)} ORDER BY id`,
  );
  return rows.map((row) => row.id);
};

beforeAll(async () => {
  owner = await createTestDatabase();
  jobs = await connectAs(owner.url, 'jobs');
  org = await seedOrg(owner.db, 'a');
  // Linha de outra origem no mesmo município (o seed): o pipeline não mexe.
  await owner.db.insert(schema.poi).values({
    id: 'm0-poi-0',
    categoria: 'parque',
    nome: 'Parque do protótipo',
    geom: { lat: -23.66, lon: -46.53 },
    fonte: 'protótipo',
    versao: 'm0-prototipo',
    codigoIbge: CODE,
  });
  const [listing] = await owner.db
    .insert(schema.listing)
    .values({
      orgId: org.orgId,
      responsavelId: org.userId,
      codigo: 'RUA',
      status: 'publicado',
      finalidade: 'venda',
      tipo: 'casa',
      titulo: 'Casa no nível rua',
      preco: 500000,
      rua: 'Rua das Figueiras, 10',
      bairro: 'Jardim',
      cidade: 'Santo André',
      codigoIbge: CODE,
      geom: EXACT,
      nivelLocalizacao: 'rua',
      publicadoEm: new Date(),
    })
    .returning();
  listingId = listing!.id;
});
afterAll(async () => {
  await jobs?.close();
  await owner?.drop();
});

describe('carga do entorno', () => {
  it('grava as três tabelas, avisa e recalcula o nível rua', async () => {
    const before = await published();
    expect(before.ponto).not.toEqual(MIDDLE); // sem rua carregada: ponto deslocado

    const result = await load(first);

    expect(result.municipios[0]!.mudou).toEqual({ pois: true, ruas: true, bairros: true });
    expect(result.imoveisNivelRua).toBeGreaterThanOrEqual(1);
    expect(await ids('poi')).toEqual(expect.arrayContaining(['m0-poi-0', 'osm-n1', 'osm-w2']));
    expect(await ids('neighborhood')).toEqual(
      expect.arrayContaining([`osm-${CODE}-n20`, `osm-${CODE}-w21`]),
    );
    const after = await published();
    expect(after.ponto!.lon).toBeCloseTo(MIDDLE.lon, 5);
    expect(after.ponto!.lat).toBeCloseTo(MIDDLE.lat, 5);
    // Recalcular não conta como atualização do anúncio (RF-45).
    expect(after.alterado).toEqual(before.alterado);
    expect(sent).toHaveLength(1);
    expect(QueueMessage.parse(sent[0])).toMatchObject({
      tipo: 'poi.updated',
      dados: { codigoIbge: CODE, versao: '2026-12-aaa' },
    });
  });

  it('repetir não muda nem avisa; reenvio só quando pedido, com o mesmo id', async () => {
    const result = await load(first);
    expect(result.municipios[0]!.mudou).toEqual({ pois: false, ruas: false, bairros: false });
    expect(sent).toHaveLength(1);
    await load(first, true);
    expect(sent).toHaveLength(2);
    expect(sent[1]!.id).toBe(sent[0]!.id);
  });

  it('versão nova troca só o que é do pipeline e preserva o id que continua', async () => {
    await owner.db.insert(schema.listingNearby).values({
      orgId: org.orgId,
      listingId,
      categoria: 'estacao',
      poiId: 'osm-n1',
      distanciaM: 400,
      versaoPoi: '2026-12-aaa',
    });

    const result = await load(second);

    expect(result.municipios[0]!.mudou).toEqual({ pois: true, ruas: false, bairros: false });
    const found = await ids('poi');
    expect(found).toContain('m0-poi-0');
    expect(found).toContain('osm-n1');
    expect(found).not.toContain('osm-w2');
    const { rows } = await owner.db.execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM listing_nearby WHERE listing_id = ${listingId} AND poi_id = 'osm-n1'`,
    );
    expect(rows[0]!.n).toBe(1);
    expect(sent.at(-1)!.dados.versao).toBe('2027-01-bbb');
  });

  it('recusa arquivo com linha de outra origem ou fora do formato', () => {
    const broken = [
      { ...first, pois: [{ ...station, id: 'm0-poi-0' }] },
      { ...first, pois: [{ ...station, categoria: 'padaria' }] },
      { ...first, bairros: [{ id: `osm-${CODE}-n1`, nome: 'X', geom: 'LINESTRING (0 0, 1 1)' }] },
      { ...first, codigoIbge: '123' },
    ];
    for (const data of broken) expect(() => parseMapData(data)).toThrow();
  });
});
