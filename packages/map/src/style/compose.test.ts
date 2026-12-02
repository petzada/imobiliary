import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';

import { qualitySettings } from '../quality';
import { manifestFixture } from '../test/fixtures';
import { baseTheme } from './base';
import { composeStyle, type StyleInput } from './compose';
import { insertionPoint, slotOf } from './theme';

const input = (extra: Partial<StyleInput> = {}): StyleInput => ({
  theme: baseTheme,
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
      expect(JSON.stringify(layer.paint?.['fill-extrusion-height'])).not.toContain('feature-state');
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

  it('inclui a base do Brasil sem prédios e respeita o perfil 2d', () => {
    const style = composeStyle(
      input({ base: 'br-base.2026-12-v0.pmtiles', towns: [], settings: qualitySettings('2d') }),
    );
    expect(Object.keys(style.sources)).toEqual(['relevo', 'base-br']);
    expect(style.terrain).toBeUndefined();
    expect(style.layers.some((layer) => layer.type === 'fill-extrusion')).toBe(false);
  });

  it('acrescenta pacote depois sem passar por cima das faixas de cima nem dos pins', () => {
    const existing = ['fundo', 'area.quadra.a', 'rua.via.a', 'rotulo.via.a', 'imoveis.pino'];
    expect(insertionPoint(existing, 'area.quadra.b')).toBe('rua.via.a');
    expect(insertionPoint(existing, 'predio.volume.b')).toBe('rotulo.via.a');
    expect(insertionPoint(existing, 'rotulo.lugar.b')).toBe('imoveis.pino');
    expect(insertionPoint(['fundo'], 'agua.area.b')).toBeUndefined();
  });
});
