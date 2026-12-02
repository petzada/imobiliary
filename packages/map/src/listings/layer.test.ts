// @vitest-environment jsdom
// Estados dos pins contra um mapa falso; o desenho e os cliques são provados em `lab/listings.mjs`.
import type { FeatureCollection } from 'geojson';
import { toListingCard } from '@imobiliary/shared/contracts';
import { demoListings } from '@imobiliary/shared/stubs';
import type { Map } from 'maplibre-gl';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { MapViewComponentProps } from '../types';
import { createListingsLayer } from './layer';

const markers = vi.hoisted(() => ({ alive: new Set<HTMLElement>() }));
vi.mock('maplibre-gl', () => ({
  Marker: class {
    constructor(private readonly options: { element: HTMLElement }) {}
    setLngLat() {
      return this;
    }
    addTo() {
      markers.alive.add(this.options.element);
      return this;
    }
    remove() {
      markers.alive.delete(this.options.element);
    }
  },
}));

type Handler = (event: unknown) => void;
function fakeMap() {
  const states = new globalThis.Map<number, Record<string, boolean>>();
  const sources: Record<string, { setData: ReturnType<typeof vi.fn> }> = {};
  const handlers = new globalThis.Map<string, Handler>();
  const moving = { now: false };
  const rendered = vi.fn((): unknown[] => []);
  const map = {
    addSprite: vi.fn(),
    addSource: (id: string) =>
      (sources[id] = {
        setData: vi.fn(),
        getClusterExpansionZoom: () => Promise.resolve(15),
      } as never),
    getSource: (id: string) => sources[id],
    addLayer: vi.fn(),
    getContainer: () => document.body,
    getCanvas: () => document.createElement('canvas'),
    setFeatureState: ({ id }: { id: number }, value: Record<string, boolean>) =>
      states.set(id, { ...states.get(id), ...value }),
    removeFeatureState: () => states.clear(),
    queryRenderedFeatures: rendered,
    isMoving: () => moving.now,
    easeTo: vi.fn(),
    on: (type: string, handler: Handler) => handlers.set(type, handler),
  };
  return {
    map: map as unknown as Map,
    states,
    sources,
    handlers,
    moving,
    rendered,
    easeTo: map.easeTo,
  };
}

const cards = demoListings.map(toListingCard);
const idOf = (listing: string) => cards.findIndex((card) => card.id === listing) + 1;
let props: MapViewComponentProps;
beforeEach(() => {
  markers.alive.clear();
  props = { mode: 'vitrine', listings: cards, tilesUrl: 'http://tiles.test' };
});

function mounted() {
  const fake = fakeMap();
  const layer = createListingsLayer(fake.map, () => props);
  const apply = (next: Partial<MapViewComponentProps> = {}) => {
    props = { ...props, ...next };
    layer.update();
  };
  apply();
  return { ...fake, layer, apply };
}

describe('camada de imóveis', () => {
  it('esmaece quem não passa no filtro e só refaz os grupos quando muda', () => {
    const { states, sources, apply } = mounted();
    const setData = sources.imoveis!.setData;
    expect(setData).toHaveBeenCalledTimes(1);
    apply({ filters: { finalidade: 'locacao' } });
    expect(states.get(idOf('a2'))).toMatchObject({ esmaecido: true });
    expect(states.get(idOf('a3'))?.esmaecido).toBeFalsy();
    expect(setData).toHaveBeenCalledTimes(2);
    apply({ filters: { finalidade: 'locacao', ordem: 'preco_asc' } });
    expect(setData).toHaveBeenCalledTimes(2);
    apply({ filters: {} });
    expect(states.get(idOf('a2'))).toMatchObject({ esmaecido: false });
  });

  it('um único marcador HTML, o do selecionado, e área só fora do nível exato', () => {
    const { states, sources, apply } = mounted();
    const area = () => sources['imoveis-area']!.setData.mock.lastCall![0] as FeatureCollection;
    apply({ selectedId: 'a1' });
    apply({ selectedId: 'a2' });
    expect(markers.alive.size).toBe(1);
    expect(states.get(idOf('a1'))).toMatchObject({ selecionado: false });
    expect(states.get(idOf('a2'))).toMatchObject({ selecionado: true });
    expect(area().features).toEqual([]);
    apply({ selectedId: 'a1' });
    expect(area().features).toHaveLength(1);
    apply({ listings: [...cards] });
    expect(markers.alive.size).toBe(1);
    apply({ listings: [...cards], selectedId: null });
    expect(markers.alive.size).toBe(0);
  });

  it('destaca pin e grupo pelo hover da lista e avisa o hover do mapa', () => {
    const { states, handlers, moving, rendered, apply } = mounted();
    rendered.mockReturnValue([{ id: 900 }]);
    apply({ hoveredId: 'a4' });
    expect(states.get(idOf('a4'))).toMatchObject({ hover: true });
    expect(states.get(900)).toMatchObject({ hover: true });
    apply({ hoveredId: null });
    expect(states.get(900)).toMatchObject({ hover: false });
    const onHover = vi.fn();
    props = { ...props, onHover };
    const move = () => handlers.get('mousemove')!({ point: { x: 1, y: 1 } });
    rendered.mockReturnValue([{ id: idOf('h1'), properties: {} }]);
    moving.now = true;
    move();
    expect(onHover).not.toHaveBeenCalled();
    moving.now = false;
    move();
    move();
    handlers.get('mouseout')!({});
    expect(onHover.mock.calls).toEqual([['h1'], [null]]);
  });

  it('clique no pin seleciona, no grupo aproxima e no vazio limpa a seleção', async () => {
    const { handlers, rendered, easeTo, apply } = mounted();
    const onSelect = vi.fn();
    apply({ onSelect });
    const click = () => handlers.get('click')!({ point: { x: 1, y: 1 } });
    rendered.mockReturnValue([{ id: idOf('h2'), properties: {} }]);
    click();
    rendered.mockReturnValue([
      {
        properties: { point_count: 3, cluster_id: 900 },
        geometry: { coordinates: [-46.5, -23.6] },
      },
    ]);
    click();
    await Promise.resolve();
    expect(easeTo).toHaveBeenCalledWith({ center: [-46.5, -23.6], zoom: 15.5 });
    rendered.mockReturnValue([]);
    click();
    apply({ selectedId: 'h2' });
    click();
    expect(onSelect.mock.calls).toEqual([['h2'], [null]]);
  });
});
