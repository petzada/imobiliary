import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import type { LayerSpecification } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';

import { qualitySettings } from '../quality';
import { manifestFixture, SANTO_ANDRE } from '../test/fixtures';
import { composeStyle, type StyleInput } from './compose';
import { maqueteTheme } from './maquete';
import { contrast, PALETTE, TEXT, TOKENS } from './palette';
import { insertionPoint, slotOf } from './theme';

const input = (extra: Partial<StyleInput> = {}): StyleInput => ({
  theme: maqueteTheme,
  tilesUrl: 'http://127.0.0.1:8788',
  transport: 'xyz',
  base: null,
  towns: manifestFixture().municipios,
  terrain: { type: 'raster-dem', tiles: ['relevo-1://{z}/{x}/{y}'], encoding: 'terrarium' },
  settings: qualitySettings('alto', 1),
  ...extra,
});

describe('estilo por pacote', () => {
  it('é válido e tem uma fonte de base e uma de prédios por município', () => {
    const style = composeStyle(input());
    expect(validateStyleMin(style)).toEqual([]);
    expect(Object.keys(style.sources)).toEqual([
      'relevo',
      'base-3547809',
      'predios-3547809',
      'base-3548807',
      'predios-3548807',
    ]);
    expect(style.sources['base-3547809']).toMatchObject({
      url: 'http://127.0.0.1:8788/3547809-base.2026-12-v0.json',
    });
    expect(composeStyle(input({ transport: 'pmtiles' })).sources['base-3547809']).toMatchObject({
      url: 'pmtiles://http://127.0.0.1:8788/3547809-base.2026-12-v0.pmtiles',
    });
  });

  it('desenha cada faixa de todos os pacotes antes da seguinte', () => {
    const ranks = composeStyle(input())
      .layers.slice(1)
      .map((layer) => slotOf(layer.id));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });

  it('esconde prédio pela opacidade com feature-state, nunca pela altura (ADR 0001)', () => {
    const extrusions = composeStyle(input()).layers.filter((l) => l.type === 'fill-extrusion');
    expect(extrusions).toHaveLength(2);
    for (const layer of extrusions) {
      expect(JSON.stringify(layer.paint?.['fill-extrusion-opacity'])).toContain('feature-state');
      expect(JSON.stringify(layer.paint?.['fill-extrusion-height'])).not.toContain('foco');
    }
  });

  it('usa as camadas dos pacotes do E04 e não baixa as árvores', () => {
    const style = composeStyle(input());
    const layers = new Set(
      style.layers.map((layer) => ('source-layer' in layer ? layer['source-layer'] : '')),
    );
    expect([...layers].filter(Boolean).sort()).toEqual([
      'buildings',
      'green',
      'landuse',
      'place_labels',
      'poi_labels',
      'rail',
      'roads',
      'water',
    ]);
    expect(Object.keys(style.sources).some((id) => id.includes('arvores'))).toBe(false);
  });

  it('toda cor sai da paleta e todo texto usa uma cor de rótulo com contraste conferido', () => {
    const style = composeStyle(input());
    const known = new Set<string>([...Object.values(PALETTE), ...Object.values(TOKENS)]);
    const texts = new Set<string>(Object.values(TEXT));
    const colors = (value: unknown) => JSON.stringify(value ?? null).match(/#[0-9a-f]{6}/g) ?? [];
    for (const layer of style.layers) {
      // Os prédios variam em tons vizinhos da paleta, conferidos no teste seguinte.
      if (layer.type === 'fill-extrusion') continue;
      const { 'text-color': text, ...paint } = { ...layer.paint } as Record<string, unknown>;
      for (const color of colors(text)) expect(texts.has(color), `${layer.id} ${color}`).toBe(true);
      // O ponto do entorno (no `text-field`) é desenho, não texto: cor de token.
      for (const color of colors([paint, layer.layout])) {
        expect(known.has(color) || texts.has(color), `${layer.id} ${color}`).toBe(true);
      }
    }
    for (const color of colors(style.sky)) expect(known.has(color), color).toBe(true);
  });

  it('prédios quase brancos, com a casa em tom cerâmico suave', () => {
    const [layer] = composeStyle(input()).layers.filter((l) => l.type === 'fill-extrusion');
    // O último braço do `case` é a cor de quem não é imóvel em destaque.
    const paint = layer!.paint?.['fill-extrusion-color'] as unknown[];
    expect(paint).toContain(PALETTE.listing);
    expect(paint).toContain(PALETTE.listingSelected);
    const color = JSON.stringify(paint.at(-1));
    expect(color).toContain('"casa"');
    for (const hex of color.match(/#[0-9a-f]{6}/g)!) {
      expect(contrast(hex, TOKENS.surface), hex).toBeLessThan(1.35);
    }
    expect(layer!.paint?.['fill-extrusion-vertical-gradient']).toBe(true);
  });

  it('nome de rua acompanha a via; no celular há menos rótulos e prédios só no z15', () => {
    const layersOf = (profile: 'alto' | 'leve') =>
      composeStyle(input({ settings: qualitySettings(profile) })).layers;
    const labels = (profile: 'alto' | 'leve') =>
      layersOf(profile).filter((l) => l.type === 'symbol' && l.id.endsWith(SANTO_ANDRE));
    expect(labels('alto')[0]).toMatchObject({
      minzoom: 14,
      layout: { 'symbol-placement': 'line' },
    });
    // Zoom a partir do qual o que não é principal aparece; `0` = sempre.
    const near = (layer: LayerSpecification) =>
      Number(/\[">=",\["zoom"\],(\d+)\]/.exec(JSON.stringify(layer))?.[1] ?? 0);
    expect(labels('alto').map(near)).toEqual([0, 15, 14]);
    expect(labels('leve').map(near)).toEqual([16, 16, 15]);
    // Entre perfis, só zoom e filtro mudam: é o que o motor reaplica ao trocar a qualidade.
    const strip = (layers: LayerSpecification[]) =>
      layers.map((layer) => ({ ...layer, minzoom: 0, filter: null, layout: null }));
    expect(strip(layersOf('leve'))).toEqual(strip(layersOf('alto')));
    expect(layersOf('leve').find((l) => l.type === 'fill-extrusion')).toMatchObject({
      minzoom: 15,
    });
    // Sombreado do relevo, trilhas e dormentes ficam fora do celular (fps).
    const drawn = (profile: 'alto' | 'leve') =>
      layersOf(profile).filter((l) => l.layout?.visibility !== 'none' && (l.minzoom ?? 0) < 24);
    expect(drawn('alto').length - drawn('leve').length).toBe(5);
    expect(qualitySettings('alto').terrainExaggeration).toBe(1.4);
    expect(qualitySettings('leve').terrainExaggeration).toBe(1.2);
  });

  it('inclui a base do Brasil sem prédios e respeita o perfil 2d', () => {
    const style = composeStyle(
      input({ base: 'br-base.2026-12-v0.pmtiles', towns: [], settings: qualitySettings('2d') }),
    );
    expect(Object.keys(style.sources)).toEqual(['relevo', 'base-br']);
    expect(style.terrain).toBeUndefined();
    expect(style.layers.some((layer) => layer.type === 'fill-extrusion')).toBe(false);
    expect(style.layers.find((layer) => layer.id === 'relevo')?.layout).toEqual({
      visibility: 'none',
    });
    // A base do Brasil não tem uso do solo, ferrovia nem entorno, e traz rodovias desde o z4.
    const layers = style.layers.flatMap((l) => ('source-layer' in l ? [l['source-layer']] : []));
    expect([...new Set(layers)].sort()).toEqual(['green', 'place_labels', 'roads', 'water']);
    expect(style.layers.find((layer) => layer.id === 'rua.via.br')).toMatchObject({ minzoom: 4 });
    const places = JSON.stringify(style.layers.find((layer) => layer.id === 'rotulo.lugar.br'));
    expect(places).toContain('"state"');
  });

  it('acrescenta pacote depois sem passar por cima das faixas de cima nem dos pins', () => {
    const existing = ['fundo', 'area.quadra.a', 'rua.via.a', 'rotulo.via.a', 'imoveis.pino'];
    expect(insertionPoint(existing, 'area.quadra.b')).toBe('rua.via.a');
    expect(insertionPoint(existing, 'predio.volume.b')).toBe('rotulo.via.a');
    expect(insertionPoint(existing, 'rotulo.lugar.b')).toBe('imoveis.pino');
    expect(insertionPoint(['fundo'], 'agua.area.b')).toBeUndefined();
  });
});
