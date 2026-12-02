// Estilo mínimo para a prova (não é o estilo final, que é do E05-03). Sem `glyphs`: o MapLibre
// desenha os rótulos com a fonte local.
import { SOL } from './config.js';

const classes = (largura) => [
  'interpolate',
  ['exponential', 1.5],
  ['zoom'],
  12,
  ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 2 * largura, 0.6 * largura],
  18,
  ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 24 * largura, 12 * largura],
];

export function estilo({ tiles, arquivos, leve, terreno, predios, rotulos, fonte }) {
  // `pmtiles`: o cliente lê o arquivo por HTTP range. `xyz`: o Worker entrega cada tile numa URL
  // própria (TileJSON), que o cache do navegador guarda.
  const url = (nome) =>
    fonte === 'xyz'
      ? `${tiles}/${nome.replace(/\.pmtiles$/, '')}.json`
      : `pmtiles://${tiles}/${nome}`;
  const base = (id, tipo, camada, paint, extra = {}) => ({
    id,
    type: tipo,
    source: 'base',
    'source-layer': camada,
    paint,
    ...extra,
  });
  const camadas = [
    { id: 'chao', type: 'background', paint: { 'background-color': '#efebe3' } },
    base('verde', 'fill', 'landcover', { 'fill-color': '#d3e0cc' }),
    base('parque', 'fill', 'park', { 'fill-color': '#c9dcc2', 'fill-opacity': 0.8 }),
    base('agua', 'fill', 'water', { 'fill-color': '#bcd9ea' }),
    base('corrego', 'line', 'waterway', { 'line-color': '#bcd9ea', 'line-width': 1.5 }),
    base(
      'rua-borda',
      'line',
      'transportation',
      { 'line-color': '#cfc7b8', 'line-width': classes(1.25) },
      { minzoom: 10, layout: { 'line-cap': 'round', 'line-join': 'round' } },
    ),
    base(
      'rua',
      'line',
      'transportation',
      { 'line-color': '#ffffff', 'line-width': classes(1) },
      { minzoom: 10, layout: { 'line-cap': 'round', 'line-join': 'round' } },
    ),
  ];
  const extrusao = {
    type: 'fill-extrusion',
    minzoom: leve ? 15 : 14,
    paint: {
      'fill-extrusion-color': '#f7f4ee',
      'fill-extrusion-vertical-gradient': true,
    },
  };
  if (predios === 'tiles') {
    camadas.push({
      ...extrusao,
      id: 'predios',
      source: 'predios',
      'source-layer': 'building',
      paint: { ...extrusao.paint, 'fill-extrusion-height': ['get', 'render_height'] },
    });
  }
  if (predios === 'amostra') {
    camadas.push({
      ...extrusao,
      id: 'predios',
      source: 'amostra',
      paint: { ...extrusao.paint, 'fill-extrusion-height': ['get', 'altura'] },
    });
  }
  if (rotulos) {
    camadas.push(
      base(
        'rua-nome',
        'symbol',
        'transportation_name',
        { 'text-color': '#4a463f', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
        {
          minzoom: leve ? 15 : 14,
          layout: {
            'symbol-placement': 'line',
            'text-field': ['get', 'name'],
            'text-font': ['sans-serif'],
            'text-size': 12,
          },
        },
      ),
    );
    if (!leve) {
      camadas.push(
        base(
          'poi',
          'symbol',
          'poi',
          { 'text-color': '#2f5d50', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
          {
            minzoom: 15,
            filter: ['<=', ['get', 'rank'], 10],
            layout: { 'text-field': ['get', 'name'], 'text-font': ['sans-serif'], 'text-size': 11 },
          },
        ),
      );
    }
  }
  const sources = {
    base: { type: 'vector', url: url(arquivos.base) },
    predios: { type: 'vector', url: url(arquivos.predios) },
    dem: { type: 'raster-dem', url: url(arquivos.dem), encoding: 'terrarium', tileSize: 256 },
  };
  if (predios === 'amostra') sources.amostra = { type: 'geojson', data: './amostra.geojson' };
  return {
    version: 8,
    sources,
    layers: camadas,
    light: { anchor: 'map', position: [1.4, SOL.azimute, 90 - SOL.elevacao], intensity: 0.35 },
    sky: { 'sky-color': '#bfd9ee', 'horizon-color': '#f4efe6', 'fog-color': '#efebe3' },
    ...(terreno ? { terrain: { source: 'dem', exaggeration: leve ? 1.2 : 1.4 } } : {}),
  };
}
