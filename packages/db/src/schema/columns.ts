// Colunas e tipos reutilizados pelo esquema.
import type { GeoPoint } from '@imobiliary/shared/contracts';
import { sql } from 'drizzle-orm';
import { customType, text, timestamp } from 'drizzle-orm/pg-core';

/** Lê o EWKB hexadecimal que o PostGIS devolve para um ponto. */
export function parsePoint(hex: string): GeoPoint {
  const bytes = Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));
  const view = new DataView(bytes.buffer);
  const littleEndian = view.getUint8(0) === 1;
  const type = view.getUint32(1, littleEndian);
  if ((type & 0xff) !== 1) throw new Error('Geometria recebida não é um ponto.');
  const offset = type & 0x20000000 ? 9 : 5; // com ou sem SRID
  return {
    lon: view.getFloat64(offset, littleEndian),
    lat: view.getFloat64(offset + 8, littleEndian),
  };
}

export const point4326 = customType<{ data: GeoPoint; driverData: string }>({
  dataType: () => 'geometry(Point,4326)',
  toDriver: ({ lon, lat }) => {
    // A mensagem não repete o valor: a coordenada exata não pode ir para log (RNF-20).
    if (!(Math.abs(lon) <= 180 && Math.abs(lat) <= 90)) throw new Error('Coordenada inválida.');
    return `SRID=4326;POINT(${lon} ${lat})`;
  },
  fromDriver: parsePoint,
});

/** Grava EWKT (`SRID=4326;LINESTRING(...)`); na leitura, use `ST_AsGeoJSON`. */
export const lineString4326 = customType<{ data: string }>({
  dataType: () => 'geometry(LineString,4326)',
});

/** Ponto ou multipolígono (bairros). Mesma convenção de `lineString4326`. */
export const geometry4326 = customType<{ data: string }>({
  dataType: () => 'geometry(Geometry,4326)',
});

export const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

/** Hora do dia `HH:MM`, como no contrato. */
export const horaMinuto = customType<{ data: string; driverData: string }>({
  dataType: () => 'time',
  fromDriver: (value) => value.slice(0, 5),
});

/** Ids são texto opaco (contratos da E02-03); o banco gera um UUID quando ninguém informa. */
export const id = () =>
  text('id')
    .primaryKey()
    .default(sql`gen_random_uuid()::text`);

export const momento = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const criadoEm = () => momento('criado_em').notNull().defaultNow();

export const atualizadoEm = () =>
  momento('atualizado_em')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
