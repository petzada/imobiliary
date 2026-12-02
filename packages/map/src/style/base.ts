// Estilo base, simples e substituível (o visual "maquete ao sol" é o E05-03). Sem `glyphs`: o
// MapLibre desenha os rótulos com a fonte local.
import type { ExpressionSpecification, LayerSpecification } from 'maplibre-gl';

import { DEFAULT_SUN, type MapTheme, type PackageRef, type Slot } from './theme';

const COLORS = {
  ground: '#efebe3',
  residential: '#ebe6dd',
  green: '#d3e0cc',
  water: '#bcd9ea',
  roadCasing: '#cfc7b8',
  road: '#ffffff',
  rail: '#b8b0a2',
  building: '#f7f4ee',
  text: '#4a463f',
  halo: '#ffffff',
  sky: '#bfd9ee',
  horizon: '#f4efe6',
};

// Camadas dos pacotes do E04-04 e, enquanto o R2 local tiver o build `m0` da prova, as do perfil
// OpenMapTiles dele. O segundo sai quando o E04-07 publicar o ABC.
const CURRENT = {
  green: ['green'],
  roads: 'roads',
  roadNames: 'roads',
  rail: 'rail',
  places: 'place_labels',
  buildings: 'buildings',
};
const M0: typeof CURRENT = {
  green: ['landcover', 'park'],
  roads: 'transportation',
  roadNames: 'transportation_name',
  rail: '',
  places: 'place',
  buildings: 'building',
};
const schema = (versao: string) => (versao.endsWith('-m0') ? M0 : CURRENT);

const MAIN_ROADS = ['motorway', 'trunk', 'primary', 'secondary'];
const roadWidth = (scale: number): ExpressionSpecification => [
  'interpolate',
  ['exponential', 1.5],
  ['zoom'],
  10,
  ['match', ['get', 'class'], MAIN_ROADS, 1.4 * scale, 0.4 * scale],
  18,
  ['match', ['get', 'class'], MAIN_ROADS, 24 * scale, ['path', 'track'], 3 * scale, 12 * scale],
];
const polygons: ExpressionSpecification = ['==', ['geometry-type'], 'Polygon'];
const lines: ExpressionSpecification = ['==', ['geometry-type'], 'LineString'];
const notRail: ExpressionSpecification = [
  '!',
  ['match', ['get', 'class'], ['rail', 'transit', 'ferry'], true, false],
];
const label = { 'text-color': COLORS.text, 'text-halo-color': COLORS.halo, 'text-halo-width': 1.5 };
const text = (size: number) => ({
  'text-field': ['get', 'name'] as ExpressionSpecification,
  'text-font': ['sans-serif'],
  'text-size': size,
});

function packageLayers(pkg: PackageRef, buildingMinZoom: number): LayerSpecification[] {
  const names = schema(pkg.versao);
  const id = (slot: Slot, name: string) => `${slot}.${name}.${pkg.id}`;
  const base = (layer: string) => ({ source: pkg.baseSource, 'source-layer': layer });
  const fill = (slot: Slot, name: string, layer: string, color: string): LayerSpecification => ({
    id: id(slot, name),
    type: 'fill',
    ...base(layer),
    filter: polygons,
    paint: { 'fill-color': color },
  });
  const road = (slot: Slot, color: string, scale: number): LayerSpecification => ({
    id: id(slot, 'via'),
    type: 'line',
    ...base(names.roads),
    minzoom: 8,
    filter: notRail,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': roadWidth(scale) },
  });
  const layers: LayerSpecification[] = [
    fill('area', 'quadra', 'landuse', COLORS.residential),
    ...names.green.map((layer) => fill('area', layer, layer, COLORS.green)),
    fill('agua', 'area', 'water', COLORS.water),
    {
      id: id('agua', 'curso'),
      type: 'line',
      ...base(names === M0 ? 'waterway' : 'water'),
      filter: lines,
      paint: { 'line-color': COLORS.water, 'line-width': 1.5 },
    },
    road('rua-borda', COLORS.roadCasing, 1.3),
    road('rua', COLORS.road, 1),
    {
      id: id('rotulo', 'via'),
      type: 'symbol',
      ...base(names.roadNames),
      minzoom: 14,
      layout: { 'symbol-placement': 'line', ...text(12) },
      paint: label,
    },
    {
      id: id('rotulo', 'lugar'),
      type: 'symbol',
      ...base(names.places),
      maxzoom: 15,
      layout: text(13),
      paint: label,
    },
  ];
  if (names.rail) {
    layers.push({
      id: id('rua', 'trilho'),
      type: 'line',
      ...base(names.rail),
      paint: { 'line-color': COLORS.rail, 'line-width': 1.5 },
    });
  }
  if (pkg.buildingSource) {
    layers.push({
      id: id('predio', 'volume'),
      type: 'fill-extrusion',
      source: pkg.buildingSource,
      'source-layer': names.buildings,
      minzoom: buildingMinZoom,
      paint: {
        'fill-extrusion-color': COLORS.building,
        'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6],
        // Esconder o prédio sob a imersão ou o destaque é pela opacidade: com altura 0 sobra
        // uma placa plana na encosta (ADR 0001).
        'fill-extrusion-opacity': ['case', ['boolean', ['feature-state', 'foco'], false], 0, 1],
        'fill-extrusion-vertical-gradient': true,
      },
    });
  }
  return layers;
}

export const baseTheme: MapTheme = {
  sun: DEFAULT_SUN,
  background: { id: 'fundo', type: 'background', paint: { 'background-color': COLORS.ground } },
  light: {
    anchor: 'map',
    position: [1.4, DEFAULT_SUN.azimute, 90 - DEFAULT_SUN.elevacao],
    intensity: 0.35,
  },
  sky: { 'sky-color': COLORS.sky, 'horizon-color': COLORS.horizon, 'fog-color': COLORS.ground },
  packageLayers,
  buildingSourceLayer: (versao) => schema(versao).buildings,
};
