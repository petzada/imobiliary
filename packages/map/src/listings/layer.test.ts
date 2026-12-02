// @vitest-environment jsdom
// Estados dos pins contra um mapa falso; o desenho e os cliques são provados em `lab/listings.mjs`.
import type { FeatureCollection } from 'geojson';
import type { Map } from 'maplibre-gl';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { buildingFeatureId } from '../buildings';
import { DEMO_BUILDINGS, withDemoBuildings } from '../test/demo-buildings';
import { demoCards } from '../test/fixtures';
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
  const buildings = new globalThis.Map<string, Record<string, unknown>>();
  const filters = new globalThis.Map<string, unknown>();
  const sources: Record<string, { setData: ReturnType<typeof vi.fn> }> = {};
  const handlers = new globalThis.Map<string, Handler>();
  const moving = { now: false };
  const terrain = { now: null as object | null };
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
    setFeatureState: (
      { source, id }: { source: string; id: number },
      value: Record<string, boolean>,
    ) => {
      if (source === 'imoveis') return void states.set(id, { ...states.get(id), ...value });
      const key = `${source}/${id}`;
      buildings.set(key, { ...buildings.get(key), ...value });
    },
    removeFeatureState: ({ source, id }: { source: string; id?: number }, name?: string) => {
      if (source === 'imoveis') return states.clear();
      const state = buildings.get(`${source}/${id}`);
      if (state) delete state[name!];
    },
    setFilter: (layer: string, filter: unknown) => filters.set(layer, filter),
    queryRenderedFeatures: rendered,
    isMoving: () => moving.now,
    getTerrain: () => terrain.now,
    getCenter: () => ({ lat: -23.65, lng: -46.53 }),
    getZoom: () => 17.3,
    getPitch: () => 55,
    easeTo: vi.fn(),
    on: (type: string, handler: Handler) => handlers.set(type, handler),
  };
  return {
    map: map as unknown as Map,
    states,
    buildings,
    filters,
    sources,
    handlers,
    moving,
    terrain,
    rendered,
    easeTo: map.easeTo,
  };
}

const cards = withDemoBuildings(demoCards());
const idOf = (listing: string) => cards.findIndex((card) => card.id === listing) + 1;
let props: MapViewComponentProps;
beforeEach(() => {
  markers.alive.clear();
  props = { mode: 'vitrine', listings: cards, tilesUrl: 'http://tiles.test' };
});

function mounted() {
  const fake = fakeMap();
  const layer = createListingsLayer(fake.map, () => props, {
    towns: () => [{ id: '3547809', baseSource: 'base', buildingSource: 'predios' }],
    sourceLayer: 'buildings',
  });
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

  it('destaca o prédio dos imóveis exatos com a altura do corretor, e só deles (RF-24)', () => {
    const { buildings, filters, sources, apply } = mounted();
    const a2 = `predios/${buildingFeatureId(DEMO_BUILDINGS.a2!)}`;
    const h4 = `predios/${buildingFeatureId(DEMO_BUILDINGS.h4!)}`;
    expect([...buildings.keys()].sort()).toEqual([a2, h4].sort());
    expect(buildings.get(a2)).toMatchObject({ destaque: true, selecionado: false });
    expect(buildings.get(a2)!.altura).toBeCloseTo(12 * 3.1);
    const filter = JSON.stringify(filters.get('contorno.predio.3547809'));
    expect(filter).toContain(a2.split('/')[1]);
    const lots = () => sources['imoveis-lote']!.setData;
    apply({ selectedId: 'h4' });
    expect(buildings.get(h4)).toMatchObject({ destaque: true, selecionado: true });
    // Fora do filtro o prédio volta ao normal; o contorno não refaz os tiles por isso.
    filters.clear();
    apply({ filters: { finalidade: 'locacao' } });
    expect(buildings.get(a2)).toEqual({});
    expect(buildings.get(h4)).toMatchObject({ destaque: true });
    expect(filters.size).toBe(0);
    // Todos com prédio: nenhum lote.
    expect((lots().mock.lastCall![0] as FeatureCollection).features).toEqual([]);
  });

  it('sem prédio associado marca o lote no ponto', () => {
    props = { ...props, listings: demoCards() };
    const { buildings, sources, apply } = mounted();
    const lots = () => sources['imoveis-lote']!.setData.mock.lastCall![0] as FeatureCollection;
    expect(buildings.size).toBe(0);
    expect(lots().features).toHaveLength(2);
    apply({ selectedId: 'a2' });
    expect(lots().features.map((feature) => feature.properties!.selecionado as number)).toEqual([
      1, 0,
    ]);
    apply({ listings: [] });
    expect(lots().features).toEqual([]);
  });

  it('clique e cursor no prédio destacado valem pelo imóvel; nos outros, mapa vazio', () => {
    const { handlers, rendered, apply } = mounted();
    const onSelect = vi.fn();
    const onHover = vi.fn();
    apply({ onSelect, onHover });
    const building = (ref: string) => [
      { id: buildingFeatureId(ref), layer: { id: 'predio.volume.3547809' }, properties: {} },
    ];
    rendered.mockReturnValue(building(DEMO_BUILDINGS.h4!));
    handlers.get('mousemove')!({ point: { x: 1, y: 1 } });
    handlers.get('click')!({ point: { x: 1, y: 1 } });
    rendered.mockReturnValue(building('00000000-0000-4000-8000-000000000001'));
    handlers.get('mousemove')!({ point: { x: 2, y: 2 } });
    handlers.get('click')!({ point: { x: 2, y: 2 } });
    expect(onHover.mock.calls).toEqual([['h4'], [null]]);
    expect(onSelect.mock.calls).toEqual([['h4']]);
    expect(rendered).toHaveBeenLastCalledWith(
      { x: 2, y: 2 },
      { layers: expect.arrayContaining(['predio.volume.3547809']) as string[] },
    );
  });

  it('com relevo, o clique no alto do volume acha a base descendo a coluna', () => {
    const { handlers, rendered, terrain, apply } = mounted();
    const onSelect = vi.fn();
    apply({ onSelect });
    // A base do a2 aparece 40 px abaixo do cursor; 37 m ocupam uns 68 px nesta vista.
    const base = (from: number) => (point: unknown) =>
      Array.isArray(point) && (point as number[])[1]! >= from
        ? [
            {
              id: buildingFeatureId(DEMO_BUILDINGS.a2!),
              layer: { id: 'predio.volume.3547809' },
              properties: { render_height: 18 },
            },
          ]
        : [];
    const click = () => handlers.get('click')!({ point: { x: 10, y: 100 } });
    rendered.mockImplementation(base(140) as () => unknown[]);
    click();
    expect(onSelect).not.toHaveBeenCalled();
    terrain.now = {};
    click();
    // Fundo demais para a altura do prédio: é outra coisa.
    rendered.mockImplementation(base(200) as () => unknown[]);
    click();
    expect(onSelect.mock.calls).toEqual([['a2']]);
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
