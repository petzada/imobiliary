/// <reference types="node" />
// Ruas, pontos de interesse e bairros de Santo André, tirados do protótipo (dados do
// OpenStreetMap, ODbL). Valem para o M0; o E04-05 carrega os dados do pipeline.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { NearbyCategory } from '@imobiliary/shared/contracts';
import { slugify } from '../fixtures/abc';

export const PROTOTYPE_DIR = resolve(import.meta.dirname, '../../../../prototype');
/** Versão das linhas geográficas do seed: só elas são substituídas a cada execução. */
export const GEO_VERSION = 'm0-prototipo';
const SANTO_ANDRE = '3547809';

/** Classe `c` do protótipo, da via expressa à calçada. A 7 (passarela, galeria) fica fora. */
const ROAD_CLASSES = [
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'residential',
  'service',
  'pedestrian',
];

const POI_KINDS: Record<string, NearbyCategory> = {
  'Estação CPTM': 'estacao',
  Faculdade: 'escola',
  Hospital: 'saude',
  Shopping: 'shopping',
  'Praça/Parque': 'parque',
};

interface Prototype {
  /** `[sul, oeste, norte, leste]`. */
  bbox: [number, number, number, number];
  origin: [lat: number, lon: number];
  /** Metros por grau. */
  kx: number;
  ky: number;
  /** Vértices em metros a partir da origem: `[leste, sul]`. */
  roads: { c: number; n?: string; p: [number, number][] }[];
  pois: { n: string; k: string; lat: number; lon: number }[];
  places: { n: string; lat: number; lon: number }[];
}

const point = (lon: number, lat: number) => `SRID=4326;POINT(${lon.toFixed(7)} ${lat.toFixed(7)})`;

export function readPrototypeGeo(dir = PROTOTYPE_DIR) {
  const data = JSON.parse(readFileSync(join(dir, 'data', 'santo-andre.json'), 'utf8')) as Prototype;
  const [lat0, lon0] = data.origin;
  const vertex = ([x, z]: [number, number]) =>
    `${(lon0 + x / data.kx).toFixed(7)} ${(lat0 - z / data.ky).toFixed(7)}`;

  const streets = data.roads.flatMap((road, i) => {
    const classe = ROAD_CLASSES[road.c];
    if (!road.n || !classe) return [];
    return [
      {
        id: `m0-rua-${i}`,
        nome: road.n,
        classe,
        geom: `SRID=4326;LINESTRING(${road.p.map(vertex).join(',')})`,
        codigoIbge: SANTO_ANDRE,
        versao: GEO_VERSION,
      },
    ];
  });

  const pois = data.pois.map((poi, i) => {
    const categoria = POI_KINDS[poi.k];
    if (!categoria) throw new Error(`Categoria de ponto de interesse desconhecida: ${poi.k}`);
    return {
      id: `m0-poi-${i}`,
      categoria,
      nome: poi.n,
      geom: { lat: poi.lat, lon: poi.lon },
      fonte: 'OpenStreetMap (protótipo)',
      versao: GEO_VERSION,
      codigoIbge: SANTO_ANDRE,
    };
  });

  // Só os lugares dentro do recorte do protótipo: fora dele há bairros das cidades vizinhas.
  const [south, west, north, east] = data.bbox;
  const neighborhoods = data.places
    .filter((p) => p.lat >= south && p.lat <= north && p.lon >= west && p.lon <= east)
    .map((p) => ({
      id: `m0-bairro-${slugify(p.n)}`,
      nome: p.n,
      cidade: 'Santo André',
      codigoIbge: SANTO_ANDRE,
      geom: point(p.lon, p.lat),
      versao: GEO_VERSION,
    }));

  return { streets, pois, neighborhoods };
}

export const readPrototypePhoto = (arquivo: string, dir = PROTOTYPE_DIR) =>
  readFileSync(join(dir, 'fotos', arquivo));
