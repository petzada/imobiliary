// Carga do entorno gerado pelo pipeline (E04-05) em `poi`, `street_segment` e `neighborhood`, que
// são globais (sem organização). Roda com o papel de jobs. Sem APIs de Node.
import {
  CodigoIbge,
  NearbyCategory,
  queueMessage,
  type QueueMessage,
} from '@imobiliary/shared/contracts';
import { sql } from 'drizzle-orm';
import { listJobOrganizations, withJob, type Transaction } from './access';
import type { Database } from './client';
import { neighborhood, poi, streetSegment } from './schema';

/** Só as linhas com este prefixo são do pipeline: o seed e outras origens ficam como estão. */
export const PIPELINE_ID_PREFIX = 'osm-';
export const PIPELINE_SOURCE = 'OpenStreetMap';
const CHUNK = 1000;

/** Arquivo `{ibge}-geo.json` de `pipeline/entorno`. */
export interface MapData {
  codigoIbge: string;
  cidade: string;
  versoes: { pois: string; ruas: string; bairros: string };
  pois: { id: string; categoria: NearbyCategory; nome: string; lon: number; lat: number }[];
  ruas: { id: string; nome: string; classe: string; linha: [number, number][] }[];
  /** `geom` em WKT: `POINT` ou `MULTIPOLYGON`. */
  bairros: { id: string; nome: string; geom: string }[];
}

export type PoiUpdated = Extract<QueueMessage, { tipo: 'poi.updated' }>;
/** Fila `poi.updated` (PRD §10.5.5): a de verdade na nuvem, outra implementação local e nos testes. */
export type PublishPoiUpdated = (message: PoiUpdated) => Promise<void>;

export interface MunicipalityLoad {
  codigoIbge: string;
  pois: number;
  ruas: number;
  bairros: number;
  mudou: { pois: boolean; ruas: boolean; bairros: boolean };
}

function check(condition: unknown, what: string): asserts condition {
  if (!condition) throw new Error(`Arquivo de entorno inválido: ${what}.`);
}

const isText = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const isPosition = (lon: unknown, lat: unknown) =>
  typeof lon === 'number' && typeof lat === 'number' && Math.abs(lon) <= 180 && Math.abs(lat) <= 90;

/** Confere o arquivo inteiro antes de qualquer escrita. */
export function parseMapData(value: unknown): MapData {
  const data = value as MapData;
  check(data && typeof data === 'object', 'não é um objeto');
  const code = CodigoIbge.parse(data.codigoIbge);
  check(isText(data.cidade, 80), 'cidade');
  for (const key of ['pois', 'ruas', 'bairros'] as const) {
    check(Array.isArray(data[key]), key);
    check(isText(data.versoes?.[key], 40), `versão de ${key}`);
  }
  for (const item of data.pois) {
    NearbyCategory.parse(item.categoria);
    check(item.id.startsWith(PIPELINE_ID_PREFIX) && isText(item.nome, 160), `ponto ${item.id}`);
    check(isPosition(item.lon, item.lat), `posição do ponto ${item.id}`);
  }
  const own = `${PIPELINE_ID_PREFIX}${code}-`;
  for (const item of data.ruas) {
    check(item.id.startsWith(own) && isText(item.nome, 160) && isText(item.classe, 40), item.id);
    check(item.linha.length >= 2 && item.linha.every((p) => isPosition(p[0], p[1])), item.id);
  }
  for (const item of data.bairros) {
    check(item.id.startsWith(own) && isText(item.nome, 160), item.id);
    check(/^(POINT|MULTIPOLYGON) ?\([-0-9., ()]+\)$/.test(item.geom), item.id);
  }
  return data;
}

type Table = typeof poi | typeof streetSegment | typeof neighborhood;

/** As linhas do pipeline do município já são exatamente as desta versão? */
async function isLoaded(
  tx: Transaction,
  table: Table,
  code: string,
  version: string,
  total: number,
) {
  const { rows } = await tx.execute<{ total: number; atuais: number }>(sql`
    SELECT count(*)::int AS total, (count(*) FILTER (WHERE versao = ${version}))::int AS atuais
    FROM ${table} WHERE codigo_ibge = ${code} AND starts_with(id, ${PIPELINE_ID_PREFIX})`);
  return rows[0]!.total === total && rows[0]!.atuais === total;
}

/** Apaga o que o pipeline carregou antes e a versão nova não traz mais. */
async function removeStale(tx: Transaction, table: Table, code: string, version: string) {
  await tx.execute(sql`
    DELETE FROM ${table} WHERE codigo_ibge = ${code} AND versao IS DISTINCT FROM ${version}
      AND starts_with(id, ${PIPELINE_ID_PREFIX})`);
}

function chunks<T>(rows: readonly T[]): T[][] {
  return Array.from({ length: Math.ceil(rows.length / CHUNK) }, (_, i) =>
    rows.slice(i * CHUNK, (i + 1) * CHUNK),
  );
}

const excluded = (column: string) => sql.raw(`excluded.${column}`);

async function loadPois(tx: Transaction, data: MapData) {
  const { codigoIbge, versoes } = data;
  if (await isLoaded(tx, poi, codigoIbge, versoes.pois, data.pois.length)) return false;
  const rows = data.pois.map(({ id, categoria, nome, lon, lat }) => ({
    id,
    categoria,
    nome,
    geom: { lon, lat },
    fonte: PIPELINE_SOURCE,
    versao: versoes.pois,
    codigoIbge,
  }));
  for (const part of chunks(rows)) {
    // O id é do objeto no OSM: o ponto que continua existindo mantém as distâncias já calculadas.
    await tx
      .insert(poi)
      .values(part)
      .onConflictDoUpdate({
        target: poi.id,
        set: {
          categoria: excluded('categoria'),
          nome: excluded('nome'),
          geom: excluded('geom'),
          fonte: excluded('fonte'),
          versao: excluded('versao'),
          codigoIbge: excluded('codigo_ibge'),
        },
      });
  }
  await removeStale(tx, poi, codigoIbge, versoes.pois);
  return true;
}

async function loadStreets(tx: Transaction, data: MapData) {
  const { codigoIbge, versoes } = data;
  if (await isLoaded(tx, streetSegment, codigoIbge, versoes.ruas, data.ruas.length)) return false;
  const rows = data.ruas.map(({ id, nome, classe, linha }) => ({
    id,
    nome,
    classe,
    geom: `SRID=4326;LINESTRING(${linha.map(([lon, lat]) => `${lon} ${lat}`).join(',')})`,
    codigoIbge,
    versao: versoes.ruas,
  }));
  for (const part of chunks(rows)) {
    await tx
      .insert(streetSegment)
      .values(part)
      .onConflictDoUpdate({
        target: streetSegment.id,
        set: {
          nome: excluded('nome'),
          classe: excluded('classe'),
          geom: excluded('geom'),
          versao: excluded('versao'),
        },
      });
  }
  await removeStale(tx, streetSegment, codigoIbge, versoes.ruas);
  return true;
}

async function loadNeighborhoods(tx: Transaction, data: MapData) {
  const { codigoIbge, cidade, versoes } = data;
  if (await isLoaded(tx, neighborhood, codigoIbge, versoes.bairros, data.bairros.length)) {
    return false;
  }
  const rows = data.bairros.map(({ id, nome, geom }) => ({
    id,
    nome,
    cidade,
    codigoIbge,
    geom: `SRID=4326;${geom}`,
    versao: versoes.bairros,
  }));
  for (const part of chunks(rows)) {
    await tx
      .insert(neighborhood)
      .values(part)
      .onConflictDoUpdate({
        target: neighborhood.id,
        set: { nome: excluded('nome'), geom: excluded('geom'), versao: excluded('versao') },
      });
  }
  await removeStale(tx, neighborhood, codigoIbge, versoes.bairros);
  return true;
}

/**
 * Recalcula o ponto publicado dos imóveis no nível "rua" (docs/db.md): o gatilho refaz a conta com
 * os trechos atuais. Devolve quantos imóveis passaram pelo gatilho.
 */
export async function recalculateStreetLevel(db: Database): Promise<number> {
  let total = 0;
  for (const { orgId } of await listJobOrganizations(db)) {
    total += await withJob(db, { orgId }, async (tx) => {
      const { rowCount } = await tx.execute(
        sql`UPDATE listing SET geom_publica = NULL WHERE nivel_localizacao = 'rua'`,
      );
      return rowCount ?? 0;
    });
  }
  return total;
}

export interface LoadOptions {
  publish: PublishPoiUpdated;
  /** Emite `poi.updated` mesmo sem mudança (para refazer um envio que falhou). */
  republish?: boolean;
  now?: Date;
}

/**
 * Carrega os municípios, um por transação, emite `poi.updated` para os que mudaram de versão nos
 * pontos de interesse e recalcula o nível "rua". Repetir com os mesmos arquivos não muda nada.
 */
export async function loadMapData(
  db: Database,
  datasets: readonly MapData[],
  { publish, republish = false, now = new Date() }: LoadOptions,
) {
  const municipios: MunicipalityLoad[] = [];
  for (const data of datasets) {
    const mudou = await withJob(db, 'global', async (tx) => {
      // Duas cargas ao mesmo tempo se alternam.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('imobiliary:entorno'))`);
      return {
        pois: await loadPois(tx, data),
        ruas: await loadStreets(tx, data),
        bairros: await loadNeighborhoods(tx, data),
      };
    });
    const { codigoIbge, versoes } = data;
    if (mudou.pois || republish) {
      // Depois de confirmada a transação; o id repete para o mesmo conteúdo (consumo idempotente).
      const id = `poi-updated-${codigoIbge}-${versoes.pois}`;
      const message = queueMessage(
        'poi.updated',
        { codigoIbge, versao: versoes.pois },
        { id, ocorridoEm: now.toISOString() },
      );
      await publish(message);
    }
    municipios.push({
      codigoIbge,
      pois: data.pois.length,
      ruas: data.ruas.length,
      bairros: data.bairros.length,
      mudou,
    });
  }
  return { municipios, imoveisNivelRua: await recalculateStreetLevel(db) };
}
