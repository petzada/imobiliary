// Dados geográficos globais (sem organização): pipeline do mapa e caches de consulta externa.
import { sql } from 'drizzle-orm';
import { check, index, jsonb, pgTable, text } from 'drizzle-orm/pg-core';
import {
  atualizadoEm,
  criadoEm,
  geometry4326,
  id,
  lineString4326,
  momento,
  point4326,
} from './columns';
import { coberturaStatus, poiCategoria } from './enums';

export const poi = pgTable(
  'poi',
  {
    id: id(),
    categoria: poiCategoria('categoria').notNull(),
    nome: text('nome').notNull(),
    geom: point4326('geom').notNull(),
    fonte: text('fonte').notNull(),
    versao: text('versao').notNull(),
    codigoIbge: text('codigo_ibge'),
  },
  (t) => [
    index('poi_geom_gist').using('gist', t.geom),
    index('poi_categoria_idx').on(t.categoria),
    index('poi_municipio_idx').on(t.codigoIbge, t.versao),
  ],
);

export const streetSegment = pgTable(
  'street_segment',
  {
    id: id(),
    nome: text('nome').notNull(),
    classe: text('classe').notNull(),
    geom: lineString4326('geom').notNull(),
    codigoIbge: text('codigo_ibge').notNull(),
    versao: text('versao').notNull(),
  },
  (t) => [
    index('street_segment_geom_gist').using('gist', t.geom),
    index('street_segment_municipio_idx').on(t.codigoIbge, t.versao),
    index('street_segment_nome_trgm').using('gin', sql`public.f_unaccent(${t.nome}) gin_trgm_ops`),
  ],
);

export const neighborhood = pgTable(
  'neighborhood',
  {
    id: id(),
    nome: text('nome').notNull(),
    cidade: text('cidade').notNull(),
    codigoIbge: text('codigo_ibge').notNull(),
    geom: geometry4326('geom').notNull(),
    versao: text('versao'),
  },
  (t) => [
    index('neighborhood_geom_gist').using('gist', t.geom),
    index('neighborhood_municipio_idx').on(t.codigoIbge),
    index('neighborhood_nome_trgm').using('gin', sql`public.f_unaccent(${t.nome}) gin_trgm_ops`),
    check('neighborhood_geom_tipo', sql`GeometryType(${t.geom}) IN ('POINT', 'MULTIPOLYGON')`),
  ],
);

export const municipalityCoverage = pgTable(
  'municipality_coverage',
  {
    codigoIbge: text('codigo_ibge').primaryKey(),
    nome: text('nome').notNull(),
    uf: text('uf').notNull(),
    status: coberturaStatus('status').notNull().default('fila'),
    versao: text('versao'),
    erro: text('erro'),
    publicadoEm: momento('publicado_em'),
    criadoEm: criadoEm(),
    atualizadoEm: atualizadoEm(),
  },
  (t) => [index('municipality_coverage_status_idx').on(t.status, t.criadoEm)],
);

const cache = () => ({
  chave: text('chave').primaryKey(),
  resultado: jsonb('resultado').notNull(),
  fonte: text('fonte').notNull(),
  criadoEm: criadoEm(),
});

export const cepCache = pgTable('cep_cache', cache());
export const geocodeCache = pgTable('geocode_cache', cache());
