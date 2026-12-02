// Estilo "maquete ao sol" (PRD §9.8, DESIGN.md): chão quente claro, ruas brancas com contorno,
// prédios quase brancos e casas em tom cerâmico suave. Único lugar com camadas; as cores vêm de
// `palette.ts`. Sem `glyphs`: o MapLibre desenha os rótulos com a fonte da página.
import type { ExpressionSpecification, FilterSpecification, LayerSpecification } from 'maplibre-gl';

import type { QualitySettings } from '../quality';
import { PALETTE, POI_DOT, TEXT, TOKENS, tone } from './palette';
import {
  DEFAULT_SUN,
  type MapTheme,
  outlineFilter,
  outlineLayer,
  type PackageRef,
  type Slot,
  volumeLayer,
} from './theme';

/** Camada de prédios nos pacotes (E04-04). As da base estão no `pipeline/README.md`. */
const BUILDINGS = 'buildings';

const cls: ExpressionSpecification = ['get', 'class'];
const polygons: ExpressionSpecification = ['==', ['geometry-type'], 'Polygon'];
const lines: ExpressionSpecification = ['==', ['geometry-type'], 'LineString'];
const named: ExpressionSpecification = ['has', 'name'];
const oneOf = (classes: string[]): ExpressionSpecification => ['match', cls, classes, true, false];
/** Com nome e, antes do zoom dado, só as classes de `always`. */
const since = (zoom: number, always: string[]): FilterSpecification => [
  'all',
  named,
  ['any', ['>=', ['zoom'], zoom], oneOf(always)],
];
/** O que a base do Brasil (E04-08) tem; os pacotes de município têm todas. */
const COUNTRY = ['green', 'place_labels', 'roads', 'water'];

// Largura das vias em px por classe, nos zooms 10, 14 e 18 (hierarquia do §9.8).
const ROADS: [classes: string[], z10: number, z14: number, z18: number][] = [
  [['motorway', 'trunk'], 1.8, 5, 30],
  [['primary'], 1.4, 4, 26],
  [['secondary'], 1, 3.2, 22],
  [['tertiary'], 0.6, 2.4, 18],
  [['service'], 0, 0.7, 7],
  [['pedestrian'], 0, 0.9, 8],
];
const MINOR = [0.3, 1.3, 13] as const;
const TRAILS = ['path', 'track'];
const MAIN = ROADS.slice(0, 4).flatMap(([classes]) => classes);

/** `edge` px a mais de cada lado: o contorno. Alças (`link`) têm 70% da largura. */
function roadWidth(edge: number): ExpressionSpecification {
  const at = (stop: 1 | 2 | 3, grow = 1): ExpressionSpecification => {
    const widths = ROADS.flatMap((road) => [road[0], road[stop] * grow]);
    const byClass = ['match', cls, ...widths, MINOR[stop - 1]! * grow] as ExpressionSpecification;
    return ['+', ['*', byClass, ['case', ['has', 'link'], 0.7, 1]], 2 * edge];
  };
  return [
    'interpolate',
    ['exponential', 1.6],
    ['zoom'],
    5,
    at(1, 0.6),
    10,
    at(1),
    14,
    at(2),
    18,
    at(3),
    20,
    at(3, 4),
  ];
}

/** Três tons vizinhos sorteados pelo id: a variação sutil entre prédios do §9.8. */
const varied = (tones: [string, string, string]): ExpressionSpecification => [
  'match',
  ['%', ['coalesce', ['id'], 0], 3],
  0,
  tones[0],
  1,
  tones[1],
  tones[2],
];
const BUILDING_COLOR: ExpressionSpecification = [
  'match',
  cls,
  'casa',
  varied([PALETTE.house, tone('danger', 0.95, 0.3), tone('danger', 0.92, 0.3)]),
  'predio',
  varied([PALETTE.tower, tone('danger', 0.97, 0.22), tone('danger', 0.99, 0.25)]),
  'comercial',
  PALETTE.shop,
  'industrial',
  PALETTE.plant,
  varied([tone('danger', 0.96, 0.2), tone('danger', 0.95, 0.2), tone('danger', 0.97, 0.18)]),
];

const flag = (key: 'foco' | 'destaque' | 'selecionado'): ExpressionSpecification => [
  'boolean',
  ['feature-state', key],
  false,
];

const halo = { 'text-halo-color': PALETTE.halo, 'text-halo-width': 1.6 };
const FONT = ['Plus Jakarta Sans', 'sans-serif'];
const byZoom = (z1: number, v1: number, z2: number, v2: number): ExpressionSpecification => [
  'interpolate',
  ['linear'],
  ['zoom'],
  z1,
  v1,
  z2,
  v2,
];

const TOWNS = ['city', 'town', 'village'];
/** País e estado (só na base do Brasil): caixa alta espaçada, para não se confundir com a cidade. */
const REGIONS = ['country', 'state'];
const placeSize = (city: number): ExpressionSpecification => [
  'match',
  cls,
  'city',
  city,
  ['town', 'village'],
  14,
  'country',
  14,
  'suburb',
  12.5,
  11,
];
/** Distância da luz: com 1,7 o telhado recebe luz cheia e fica da cor do prédio. */
const LIGHT_RADIUS = 1.7;

function packageLayers(pkg: PackageRef, settings: QualitySettings): LayerSpecification[] {
  const reduced = settings.labels === 'menos';
  // Trilhas e dormentes são camadas a mais sobre o relevo a cada quadro: ficam fora do celular.
  const detail = settings.relief ? 13 : 24;
  const id = (slot: Slot, name: string) => `${slot}.${name}.${pkg.id}`;
  const base = (layer: string) => ({ source: pkg.baseSource, 'source-layer': layer });
  const fill = (
    slot: Slot,
    name: string,
    layer: string,
    color: ExpressionSpecification | string,
  ): LayerSpecification => ({
    id: id(slot, name),
    type: 'fill',
    ...base(layer),
    filter: polygons,
    paint: { 'fill-color': color },
  });
  const road = (
    slot: Slot,
    name: string,
    edge: number,
    color: ExpressionSpecification | string,
  ): LayerSpecification => ({
    id: id(slot, name),
    type: 'line',
    ...base('roads'),
    // A base do Brasil traz rodovias desde o z4.
    minzoom: 4,
    filter: ['!', oneOf(TRAILS)],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': color,
      'line-width': roadWidth(edge),
      // Túnel não some: fica apagado sob o que passa por cima.
      'line-opacity': ['case', ['has', 'tunnel'], 0.45, 1],
    },
  });
  const layers: LayerSpecification[] = [
    fill('area', 'quadra', 'landuse', [
      'match',
      cls,
      ['commercial', 'industrial'],
      PALETTE.work,
      'cemetery',
      PALETTE.grass,
      PALETTE.block,
    ]),
    fill('area', 'verde', 'green', [
      'match',
      cls,
      'wood',
      PALETTE.wood,
      'park',
      PALETTE.park,
      PALETTE.grass,
    ]),
    fill('agua', 'area', 'water', PALETTE.water),
    {
      id: id('agua', 'curso'),
      type: 'line',
      ...base('water'),
      filter: lines,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': PALETTE.waterLine,
        'line-width': [
          'interpolate',
          ['exponential', 1.5],
          ['zoom'],
          10,
          0.8,
          18,
          ['match', cls, 'river', 9, 4],
        ],
      },
    },
    road('rua-borda', 'via', 1, PALETTE.roadCasing),
    {
      id: id('rua-borda', 'trilho'),
      type: 'line',
      ...base('rail'),
      paint: { 'line-color': PALETTE.rail, 'line-width': byZoom(10, 0.8, 18, 3.5) },
    },
    road('rua', 'via', 0, ['match', cls, 'pedestrian', PALETTE.path, PALETTE.road]),
    {
      id: id('rua', 'trilha'),
      type: 'line',
      ...base('roads'),
      minzoom: detail,
      filter: oneOf(TRAILS),
      paint: {
        'line-color': PALETTE.roadCasing,
        'line-width': byZoom(13, 0.8, 18, 2.4),
        'line-dasharray': [2, 1.5],
      },
    },
    {
      // Dormentes: tracejado claro por cima do trilho.
      id: id('rua', 'trilho'),
      type: 'line',
      ...base('rail'),
      minzoom: detail,
      paint: {
        'line-color': PALETTE.road,
        'line-width': byZoom(13, 0.5, 18, 1.8),
        'line-dasharray': [4, 4],
      },
    },
    {
      id: id('rotulo', 'via'),
      type: 'symbol',
      ...base('roads'),
      minzoom: 14,
      filter: reduced ? since(16, MAIN) : named,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 320,
        'text-field': ['get', 'name'],
        'text-font': FONT,
        'text-size': byZoom(14, 11.5, 18, 14),
        'text-letter-spacing': 0.02,
        'text-max-angle': 30,
        'text-padding': 4,
      },
      paint: { ...halo, 'text-color': TEXT.road },
    },
    {
      // Pontos de interesse do entorno (E04-05); o tile já define o zoom de cada categoria.
      id: id('rotulo', 'poi'),
      type: 'symbol',
      ...base('poi_labels'),
      minzoom: 12,
      filter: since(reduced ? 16 : 15, ['estacao', 'parque', 'shopping']),
      layout: {
        // O ponto é um caractere, colorido pela categoria: nenhuma imagem a baixar.
        'text-field': [
          'format',
          '●\n',
          {
            'font-scale': 0.75,
            'text-color': [
              'match',
              cls,
              ...Object.entries(POI_DOT).flat(),
              TEXT.poi,
            ] as ExpressionSpecification,
          },
          ['get', 'name'],
          {},
        ],
        'text-font': FONT,
        'text-size': byZoom(12, 11, 18, 13),
        'text-anchor': 'top',
        'text-offset': [0, -0.55],
        'text-max-width': 8,
        'text-line-height': 1.15,
        'text-padding': 6,
        'symbol-sort-key': ['match', cls, 'estacao', 0, 'parque', 1, 'shopping', 1, 2],
      },
      paint: { ...halo, 'text-color': ['match', cls, 'parque', TEXT.park, TEXT.poi] },
    },
    {
      id: id('rotulo', 'lugar'),
      type: 'symbol',
      ...base('place_labels'),
      maxzoom: 16,
      filter: since(reduced ? 15 : 14, [...TOWNS, ...REGIONS, 'suburb']),
      layout: {
        'text-field': ['get', 'name'],
        'text-font': FONT,
        'text-size': ['interpolate', ['linear'], ['zoom'], 5, placeSize(13), 10, placeSize(17)],
        'text-transform': ['match', cls, TOWNS, 'none', 'uppercase'],
        'text-letter-spacing': ['match', cls, TOWNS, -0.01, REGIONS, 0.18, 0.08],
        'text-max-width': 7,
        'text-padding': 8,
        'symbol-sort-key': ['match', cls, 'city', 0, ['town', 'village'], 1, 'suburb', 2, 3],
      },
      paint: {
        ...halo,
        'text-halo-width': 2,
        'text-color': ['match', cls, [...TOWNS, 'country'], TEXT.town, TEXT.place],
      },
    },
  ];
  if (!pkg.buildingSource) {
    return layers.filter(
      (layer) => 'source-layer' in layer && COUNTRY.includes(layer['source-layer']!),
    );
  }
  const building = {
    source: pkg.buildingSource,
    'source-layer': BUILDINGS,
    minzoom: settings.buildingMinZoom,
  };
  return [
    ...layers,
    {
      // Contorno do imóvel exato (RF-24), no chão: o MapLibre não eleva linhas.
      id: outlineLayer(pkg.id),
      type: 'line',
      ...building,
      filter: outlineFilter([]),
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': TOKENS.action,
        'line-width': ['case', flag('selecionado'), 8, 5],
        'line-opacity': ['case', flag('destaque'), 1, 0],
      },
    },
    {
      id: volumeLayer(pkg.id),
      type: 'fill-extrusion',
      ...building,
      paint: {
        'fill-extrusion-color': [
          'case',
          flag('selecionado'),
          PALETTE.listingSelected,
          flag('destaque'),
          PALETTE.listing,
          BUILDING_COLOR,
        ],
        // No imóvel exato, a altura dos pavimentos informados (RF-24).
        'fill-extrusion-height': [
          'coalesce',
          ['feature-state', 'altura'],
          ['get', 'render_height'],
          6,
        ],
        // Esconder o prédio sob a imersão é pela opacidade: com altura 0 sobra uma placa plana
        // na encosta (ADR 0001).
        'fill-extrusion-opacity': ['case', flag('foco'), 0, 1],
        'fill-extrusion-vertical-gradient': true,
      },
    },
  ];
}

export const maqueteTheme: MapTheme = {
  sun: DEFAULT_SUN,
  background: { id: 'fundo', type: 'background', paint: { 'background-color': PALETTE.ground } },
  relief: {
    'hillshade-exaggeration': 0.22,
    'hillshade-illumination-anchor': 'map',
    'hillshade-illumination-direction': DEFAULT_SUN.azimute,
    'hillshade-shadow-color': PALETTE.shade,
    'hillshade-highlight-color': PALETTE.road,
    'hillshade-accent-color': PALETTE.shade,
  },
  // Sol baixo o bastante para as faces dos prédios terem tons diferentes; o E05-09 move a luz.
  light: {
    anchor: 'map',
    position: [LIGHT_RADIUS, DEFAULT_SUN.azimute, 90 - DEFAULT_SUN.elevacao],
    color: PALETTE.sunlight,
    intensity: 0.22,
  },
  // Névoa leve só perto do horizonte, para a cidade não acabar num corte.
  sky: {
    'sky-color': PALETTE.sky,
    'horizon-color': PALETTE.horizon,
    'fog-color': PALETTE.horizon,
    'sky-horizon-blend': 0.7,
    'horizon-fog-blend': 0.6,
    'fog-ground-blend': 0.75,
  },
  packageLayers,
  buildingSourceLayer: BUILDINGS,
};
