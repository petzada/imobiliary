// Camadas dos imóveis: pins e grupos desenhados pela GPU, sem HTML por pin (E05-04). Estados por
// `feature-state`; as cores vêm dos tokens da página (os valores aqui são os mesmos, de reserva).
import type { ExpressionSpecification, LayerSpecification } from 'maplibre-gl';

export const LISTINGS = 'imoveis';
export const AREA = 'imoveis-area';
export const LOT = 'imoveis-lote';
/** De longe o lote some sob o pino. */
const LOT_MIN_ZOOM = 15;
export const LAYERS = {
  pin: 'imoveis.pino',
  cluster: 'imoveis.grupo',
  count: 'imoveis.contagem',
} as const;
export const CLUSTER_RADIUS_PX = 50;
export const CLUSTER_MAX_ZOOM = 16;
const DIMMED = 0.35;

export function listingColors(element: Element) {
  const style = getComputedStyle(element);
  const token = (name: string, fallback: string) =>
    style.getPropertyValue(`--color-${name}`).trim() || fallback;
  return {
    ink: token('ink', '#000000'),
    surface: token('surface', '#ffffff'),
    action: token('action', '#0096f7'),
  };
}

const state = (name: string): ExpressionSpecification => [
  'boolean',
  ['feature-state', name],
  false,
];
const isCluster: ExpressionSpecification = ['has', 'point_count'];
const isPin: ExpressionSpecification = ['!', isCluster];
const emptyCluster: ExpressionSpecification = ['==', ['get', 'ativos'], 0];
const clusterOpacity: ExpressionSpecification = ['case', emptyCluster, DIMMED, 1];
/** O selecionado some daqui: quem o mostra é o marcador HTML. */
const pinOpacity: ExpressionSpecification = [
  'case',
  state('selecionado'),
  0,
  state('esmaecido'),
  DIMMED,
  1,
];

export function listingLayers(colors: ReturnType<typeof listingColors>): LayerSpecification[] {
  const font = ['sans-serif'];
  return [
    {
      id: 'imoveis.area',
      type: 'fill',
      source: AREA,
      paint: { 'fill-color': colors.action, 'fill-opacity': 0.15 },
    },
    {
      id: 'imoveis.area-borda',
      type: 'line',
      source: AREA,
      paint: { 'line-color': colors.action, 'line-width': 2 },
    },
    {
      id: 'imoveis.lote',
      type: 'fill',
      source: LOT,
      minzoom: LOT_MIN_ZOOM,
      paint: { 'fill-color': colors.action, 'fill-opacity': 0.3 },
    },
    {
      id: 'imoveis.lote-borda',
      type: 'line',
      source: LOT,
      minzoom: LOT_MIN_ZOOM,
      paint: {
        'line-color': colors.action,
        'line-width': ['case', ['==', ['get', 'selecionado'], 1], 4, 2],
      },
    },
    {
      id: 'imoveis.destaque',
      type: 'circle',
      source: LISTINGS,
      filter: isPin,
      paint: {
        'circle-radius': 26,
        'circle-color': colors.action,
        'circle-opacity': ['case', state('hover'), 0.45, 0],
      },
    },
    {
      id: LAYERS.cluster,
      type: 'circle',
      source: LISTINGS,
      filter: isCluster,
      paint: {
        'circle-radius': ['step', ['get', 'point_count'], 18, 10, 22, 100, 28],
        'circle-color': colors.ink,
        'circle-opacity': clusterOpacity,
        'circle-stroke-opacity': clusterOpacity,
        'circle-stroke-width': ['case', state('hover'), 5, 2],
        'circle-stroke-color': ['case', state('hover'), colors.action, colors.surface],
      },
    },
    {
      id: LAYERS.count,
      type: 'symbol',
      source: LISTINGS,
      filter: isCluster,
      layout: {
        // Com filtro, o grupo conta quem passa; vazio, mostra o total esmaecido.
        'text-field': [
          'to-string',
          ['case', emptyCluster, ['get', 'point_count'], ['get', 'ativos']],
        ],
        'text-font': font,
        'text-size': 13,
        'text-allow-overlap': true,
      },
      paint: { 'text-color': colors.surface },
    },
    {
      id: LAYERS.pin,
      type: 'symbol',
      source: LISTINGS,
      filter: isPin,
      layout: {
        'icon-image': ['get', 'icone'],
        'icon-allow-overlap': true,
        'text-field': ['get', 'rotulo'],
        'text-font': font,
        'text-size': 12,
        'text-anchor': 'top',
        'text-offset': [0, 1.6],
        'text-optional': true,
      },
      paint: {
        'icon-opacity': pinOpacity,
        'text-opacity': pinOpacity,
        'text-color': colors.ink,
        'text-halo-color': colors.surface,
        'text-halo-width': 2,
      },
    },
  ];
}
