// Imóveis, fotos e entorno. Toda tabela filha repete `org_id` (RLS da E02-02) e a chave
// estrangeira composta impede apontar para o imóvel de outra organização.
import type { PhotoQualityFlag } from '@imobiliary/shared/contracts';
import { sql, type SQL } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { orgId, user } from './auth';
import { atualizadoEm, criadoEm, id, momento, point4326, tsvector } from './columns';
import {
  comodo,
  finalidade,
  fotoStatus,
  imovelTipo,
  importOrigem,
  listingStatus,
  nivelLocalizacao,
  poiCategoria,
} from './enums';
import { poi } from './geo';

const dinheiro = (name: string) => numeric(name, { precision: 15, scale: 2, mode: 'number' });
const area = (name: string) => numeric(name, { precision: 12, scale: 2, mode: 'number' });

const vetor = (peso: string, texto: SQL) =>
  sql`setweight(to_tsvector('portuguese'::regconfig, public.f_unaccent(${texto})), ${sql.raw(`'${peso}'`)})`;

export const listing = pgTable(
  'listing',
  {
    id: id(),
    orgId: orgId(),
    responsavelId: text('responsavel_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    codigo: text('codigo').notNull(),
    slug: text('slug').notNull().default('imovel'),
    status: listingStatus('status').notNull().default('rascunho'),
    // Campos da ficha ficam nulos enquanto o rascunho é preenchido em etapas (RF-40).
    finalidade: finalidade('finalidade'),
    tipo: imovelTipo('tipo'),
    titulo: text('titulo'),
    descricao: text('descricao'),
    preco: dinheiro('preco'),
    condominio: dinheiro('condominio'),
    iptuAnual: dinheiro('iptu_anual'),
    areaUtil: area('area_util'),
    areaTotal: area('area_total'),
    quartos: smallint('quartos'),
    suites: smallint('suites'),
    banheiros: smallint('banheiros'),
    vagas: smallint('vagas'),
    andar: smallint('andar'),
    pavimentos: smallint('pavimentos'),
    ano: smallint('ano'),
    aceitaPet: boolean('aceita_pet'),
    mobiliado: boolean('mobiliado'),
    caracteristicas: text('caracteristicas')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    tourUrl: text('tour_url'),
    cep: text('cep'),
    rua: text('rua'),
    numero: text('numero'),
    complemento: text('complemento'),
    bairro: text('bairro'),
    cidade: text('cidade'),
    codigoIbge: text('codigo_ibge'),
    /** Coordenada exata: nunca sai sem permissão (RNF-20). */
    geom: point4326('geom'),
    nivelLocalizacao: nivelLocalizacao('nivel_localizacao').notNull().default('aproximada'),
    geomPublica: point4326('geom_publica'),
    localizacaoConfirmadaEm: momento('localizacao_confirmada_em'),
    buildingRef: text('building_ref'),
    importFonte: importOrigem('import_fonte'),
    importIdExterno: text('import_id_externo'),
    publicadoEm: momento('publicado_em'),
    confirmadoEm: momento('confirmado_em'),
    alertaDisponibilidadeEm: momento('alerta_disponibilidade_em'),
    vendidoEm: momento('vendido_em'),
    excluidoEm: momento('excluido_em'),
    criadoEm: criadoEm(),
    atualizadoEm: atualizadoEm(),
    // A rua fica fora: a busca pública não pode revelar a rua de um imóvel "aproximado".
    busca: tsvector('busca').generatedAlwaysAs(
      (): SQL =>
        sql`${vetor('A', sql`coalesce(titulo, '')`)} || ${vetor('B', sql`coalesce(bairro, '') || ' ' || coalesce(cidade, '')`)} || ${vetor('C', sql`coalesce(descricao, '')`)}`,
    ),
  },
  (t) => [
    unique('listing_id_org_uq').on(t.id, t.orgId),
    unique('listing_org_codigo_uq').on(t.orgId, t.codigo),
    unique('listing_org_import_uq').on(t.orgId, t.importFonte, t.importIdExterno),
    index('listing_geom_gist').using('gist', t.geom),
    index('listing_geom_publica_gist').using('gist', t.geomPublica),
    index('listing_filtros_idx').on(t.orgId, t.status, t.finalidade, t.tipo, t.preco),
    index('listing_responsavel_idx').on(t.responsavelId),
    index('listing_municipio_idx').on(t.codigoIbge),
    index('listing_ciclo_idx').on(t.status, t.confirmadoEm),
    index('listing_busca_gin').using('gin', t.busca),
    index('listing_bairro_trgm').using('gin', sql`public.f_unaccent(${t.bairro}) gin_trgm_ops`),
    index('listing_rua_trgm').using('gin', sql`public.f_unaccent(${t.rua}) gin_trgm_ops`),
    check('listing_codigo_formato', sql`${t.codigo} ~ '^[A-Z0-9]{1,16}$'`),
    check(
      'listing_origem_import_completa',
      sql`(${t.importFonte} IS NULL) = (${t.importIdExterno} IS NULL)`,
    ),
    check('listing_preco_positivo', sql`${t.preco} > 0`),
    check('listing_valores_nao_negativos', sql`${t.condominio} >= 0 AND ${t.iptuAnual} >= 0`),
    check('listing_areas_positivas', sql`${t.areaUtil} > 0 AND ${t.areaTotal} > 0`),
    check(
      'listing_comodos_nao_negativos',
      sql`${t.quartos} >= 0 AND ${t.suites} >= 0 AND ${t.banheiros} >= 0 AND ${t.vagas} >= 0`,
    ),
  ],
);

export const listingPhoto = pgTable(
  'listing_photo',
  {
    id: id(),
    orgId: orgId(),
    listingId: text('listing_id').notNull(),
    r2Key: text('r2_key').notNull().unique(),
    ordem: integer('ordem').notNull().default(0),
    capa: boolean('capa').notNull().default(false),
    largura: integer('largura'),
    altura: integer('altura'),
    bytes: integer('bytes'),
    tipoMime: text('tipo_mime'),
    phash: text('phash'),
    comodoIa: comodo('comodo_ia'),
    comodoEditado: comodo('comodo_editado'),
    qualidadeFlags: jsonb('qualidade_flags').$type<PhotoQualityFlag[]>().notNull().default([]),
    status: fotoStatus('status').notNull().default('enviando'),
    erro: text('erro'),
    criadoEm: criadoEm(),
    atualizadoEm: atualizadoEm(),
  },
  (t) => [
    foreignKey({
      name: 'listing_photo_listing_fk',
      columns: [t.listingId, t.orgId],
      foreignColumns: [listing.id, listing.orgId],
    }).onDelete('cascade'),
    index('listing_photo_ordem_idx').on(t.listingId, t.ordem),
    uniqueIndex('listing_photo_capa_uq')
      .on(t.listingId)
      .where(sql`${t.capa}`),
    check('listing_photo_ordem_nao_negativa', sql`${t.ordem} >= 0`),
  ],
);

export const listingNearby = pgTable(
  'listing_nearby',
  {
    orgId: orgId(),
    listingId: text('listing_id').notNull(),
    categoria: poiCategoria('categoria').notNull(),
    poiId: text('poi_id')
      .notNull()
      .references(() => poi.id, { onDelete: 'cascade' }),
    distanciaM: integer('distancia_m').notNull(),
    versaoPoi: text('versao_poi').notNull(),
    calculadoEm: momento('calculado_em').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'listing_nearby_pk', columns: [t.listingId, t.categoria] }),
    foreignKey({
      name: 'listing_nearby_listing_fk',
      columns: [t.listingId, t.orgId],
      foreignColumns: [listing.id, listing.orgId],
    }).onDelete('cascade'),
    index('listing_nearby_poi_idx').on(t.poiId),
    check('listing_nearby_distancia_nao_negativa', sql`${t.distanciaM} >= 0`),
  ],
);
