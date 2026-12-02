// Leitura pública (migração 0003). A view é a única forma de a vitrine ler imóveis: sem `geom`,
// número, complemento nem CEP, e a rua só nos níveis exata e rua (RNF-20). Rode dentro de
// `withPublicHost` ou `withOrg`: sem organização no contexto, ela vem vazia.
import { boolean, numeric, pgSchema, smallint, text } from 'drizzle-orm/pg-core';
import { momento, point4326, tsvector } from './columns';
import { finalidade, imovelTipo, listingStatus, nivelLocalizacao } from './enums';

const dinheiro = (name: string) => numeric(name, { precision: 15, scale: 2, mode: 'number' });
const area = (name: string) => numeric(name, { precision: 12, scale: 2, mode: 'number' });

// O esquema não é exportado: o drizzle-kit não pode tentar criá-lo.
export const listingPublic = pgSchema('vitrine')
  .view('listing_public', {
    id: text('id').notNull(),
    responsavelId: text('responsavel_id').notNull(),
    codigo: text('codigo').notNull(),
    slug: text('slug').notNull(),
    status: listingStatus('status').notNull(),
    finalidade: finalidade('finalidade'),
    tipo: imovelTipo('tipo'),
    titulo: text('titulo'),
    descricao: text('descricao'),
    /** `null` quando vendido ou alugado (D21), como condomínio e IPTU. */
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
    caracteristicas: text('caracteristicas').array().notNull(),
    tourUrl: text('tour_url'),
    bairro: text('bairro'),
    cidade: text('cidade'),
    codigoIbge: text('codigo_ibge'),
    nivelLocalizacao: nivelLocalizacao('nivel_localizacao').notNull(),
    rua: text('rua'),
    buildingRef: text('building_ref'),
    /** O ponto publicado: o real só no nível exata. */
    geomPublica: point4326('geom_publica').notNull(),
    publicadoEm: momento('publicado_em').notNull(),
    atualizadoEm: momento('atualizado_em').notNull(),
    busca: tsvector('busca'),
  })
  .existing();
