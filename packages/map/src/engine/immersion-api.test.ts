// Extensão da imersão (§10.5.4) contra um mapa falso: o E06 usa só isto, sem editar o estilo.
import type { Map } from 'maplibre-gl';
import { describe, expect, it, vi } from 'vitest';

import { buildingFeatureId } from '../buildings';
import { immersionApi } from './immersion-api';

const GERS = '5b9eb814-e0d1-4005-ace5-819f81ac29a7';
const town = (code: string) => ({ source: `predios-${code}`, sourceLayer: 'buildings' });

function fakeMap() {
  const layers = ['fundo', 'predio.volume.a', 'rotulo.via.a', 'imoveis.pino'];
  const map = {
    getLayersOrder: () => layers,
    addLayer: vi.fn((layer: { id: string }, before: string) =>
      layers.splice(layers.indexOf(before), 0, layer.id),
    ),
    getLayer: (id: string) => (layers.includes(id) ? {} : undefined),
    removeLayer: vi.fn((id: string) => layers.splice(layers.indexOf(id), 1)),
    setFeatureState: vi.fn(),
  };
  return { map: map as unknown as Map, layers, setFeatureState: map.setFeatureState };
}
const sources = { buildings: () => [town('a'), town('b')], trees: () => [] };

describe('extensão da imersão', () => {
  it('registra a camada abaixo dos rótulos e devolve o cancelamento', () => {
    const { map, layers } = fakeMap();
    const layer = { id: 'imersao', onAdd: vi.fn(), render: vi.fn(), onRemove: vi.fn() };
    const cancel = immersionApi(map, sources).registerImmersion(layer);
    expect(layers).toEqual(['fundo', 'predio.volume.a', 'imersao', 'rotulo.via.a', 'imoveis.pino']);
    cancel();
    cancel();
    expect(layers).not.toContain('imersao');
  });

  it('esconde por `feature-state`, em todos os pacotes, sem tocar nas chaves do destaque', () => {
    const { map, setFeatureState } = fakeMap();
    const api = immersionApi(map, sources);
    api.setFocusBuildings([GERS, 7, 'demo-123'], true);
    const id = buildingFeatureId(GERS);
    expect(setFeatureState.mock.calls).toEqual([
      [{ ...town('a'), id }, { foco: true }],
      [{ ...town('b'), id }, { foco: true }],
      [{ ...town('a'), id: 7 }, { foco: true }],
      [{ ...town('b'), id: 7 }, { foco: true }],
    ]);
    api.setFocusBuildings([7], false);
    setFeatureState.mockClear();
    // Um pacote que entra depois herda só os que continuam escondidos.
    api.applyHidden([town('c')]);
    expect(setFeatureState.mock.calls).toEqual([[{ ...town('c'), id }, { foco: true }]]);
  });
});
