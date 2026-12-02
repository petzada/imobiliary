// Sondas usadas pelos roteiros do laboratório. O mapa de verdade é alcançado pela extensão de
// imersão, que é pública.
import type { Filters, ListingCard } from '@imobiliary/shared/contracts';
import type { Point } from 'geojson';
import type { Map, MapGeoJSONFeature } from 'maplibre-gl';
import type { RefObject } from 'react';

import type { MapViewRef } from '../src';
import type { LabState } from './main';

interface Lab {
  ref: RefObject<MapViewRef | null>;
  listeners: { hover: (id: string | null) => void };
  set: (patch: LabState) => void;
}

export function probes(lab: Lab, cards: readonly ListingCard[]) {
  let map: Map;
  let drawn: () => boolean = () => false;
  const featureId = (id: string) => cards.findIndex((card) => card.id === id) + 1;
  const featureState = (id: string) =>
    map.getFeatureState({ source: 'imoveis', id: featureId(id) }) as {
      hover?: boolean;
      esmaecido?: boolean;
    };
  const screenPoint = (feature: MapGeoJSONFeature) =>
    map.project((feature.geometry as Point).coordinates as [number, number]);
  const center = (id: string) => cards.find((card) => card.id === id)!.localizacao.ponto;
  /** Espera o primeiro quadro desenhado em que a condição já vale. */
  const frameWith = (condition: () => boolean) =>
    new Promise<number>((resolve, reject) => {
      const start = performance.now();
      setTimeout(() => reject(new Error('O quadro esperado não veio')), 5000);
      drawn = () => {
        if (!condition()) return false;
        resolve(performance.now() - start);
        return true;
      };
      map.triggerRepaint();
    });
  let measured = { duracaoMs: 0, quadrosEmMovimento: 0 };
  /** Altura da câmera acima do terreno sob ela, pela geometria da vista. */
  const cameraHeight = () => {
    const radians = Math.PI / 180;
    const { lat, lng } = map.getCenter();
    const metersPerPixel = (40_075_017 * Math.cos(lat * radians)) / (512 * 2 ** map.getZoom());
    const halfFov = (map.getVerticalFieldOfView() * radians) / 2;
    const distance = (map.getContainer().clientHeight / 2 / Math.tan(halfFov)) * metersPerPixel;
    const back = distance * Math.sin(map.getPitch() * radians);
    const bearing = map.getBearing() * radians;
    const ground = map.queryTerrainElevation([
      lng - (back * Math.sin(bearing)) / (111_320 * Math.cos(lat * radians)),
      lat - (back * Math.cos(bearing)) / 111_320,
    ]);
    return map.getCenterElevation() + distance * Math.cos(map.getPitch() * radians) - (ground ?? 0);
  };
  const api = {
    get map() {
      return map;
    },
    pinHoverMs: null as number | null,
    attach() {
      return new Promise<void>((resolve) => {
        lab.ref.current!.registerImmersion({
          id: 'sonda',
          onAdd: (context) => {
            map = context.map;
            resolve();
          },
          render: () => {
            if (drawn()) drawn = () => false;
          },
          onRemove: () => {},
        });
      });
    },
    idle: () =>
      new Promise<void>((resolve) => {
        map.once('idle', () => resolve());
        map.triggerRepaint();
      }),
    jump: (options: Parameters<Map['jumpTo']>[0]) => void map.jumpTo(options),
    findCluster() {
      const { width, height } = map.getContainer().getBoundingClientRect();
      const found = map
        .queryRenderedFeatures({ layers: ['imoveis.grupo'] })
        .map(screenPoint)
        .filter((p) => p.x > 200 && p.x < width - 200 && p.y > 200 && p.y < height - 100);
      return { x: found[0]!.x, y: found[0]!.y };
    },
    visiblePins(max: number) {
      const { width, height } = map.getContainer().getBoundingClientRect();
      const pins: { id: string; x: number; y: number }[] = [];
      for (const feature of map.queryRenderedFeatures({ layers: ['imoveis.pino'] })) {
        const { x, y } = screenPoint(feature);
        const free = pins.every((other) => Math.hypot(other.x - x, other.y - y) > 60);
        if (free && x > 80 && x < width - 80 && y > 80 && y < height - 80) {
          pins.push({ id: cards[Number(feature.id) - 1]!.id, x, y });
        }
        if (pins.length === max) break;
      }
      return pins;
    },
    /** Do pedido da lista ao quadro desenhado com o pin destacado. */
    timeListHover(id: string) {
      const elapsed = frameWith(() => featureState(id).hover === true);
      lab.set({ hoveredId: id });
      return elapsed;
    },
    /** Do movimento do cursor sobre o pin ao aviso `onHover` para a lista. */
    armPinHover() {
      api.pinHoverMs = null;
      let moved = 0;
      window.addEventListener('mousemove', () => (moved = performance.now()), {
        once: true,
        capture: true,
      });
      lab.listeners.hover = (id) => {
        if (id && moved) api.pinHoverMs = performance.now() - moved;
      };
    },
    /** Do filtro ao quadro com os pins esmaecidos (estado) e com os grupos recontados (dados). */
    async timeFilter(filters: Filters, dimmed: string) {
      const recounted = () =>
        map
          .queryRenderedFeatures({ layers: ['imoveis.grupo'] })
          .some(({ properties }) => Number(properties.ativos) < Number(properties.point_count));
      let pins = 0;
      const start = performance.now();
      const done = frameWith(() => {
        pins ||= featureState(dimmed).esmaecido ? performance.now() - start : 0;
        return pins > 0 && recounted();
      });
      lab.set({ filters });
      return { gruposMs: await done, pinosMs: pins };
    },
    async select(id: string, view: { zoom: number }) {
      const { lat, lon } = center(id);
      lab.set({ filters: {}, selectedId: id });
      await new Promise((ok) => setTimeout(ok, 50));
      map.stop();
      map.jumpTo({ center: [lon, lat], ...view });
    },
    camera: () => ({
      zoom: map.getZoom(),
      inclinacao: map.getPitch(),
      rumo: (map.getBearing() + 360) % 360,
      movendo: map.isMoving(),
    }),
    screenPoint(id: string) {
      const { lat, lon } = center(id);
      const { x, y } = map.project([lon, lat]);
      return { x: Math.round(x), y: Math.round(y) };
    },
    /** Conta quadros e tempo do próximo movimento. */
    armFlight() {
      measured = { duracaoMs: 0, quadrosEmMovimento: 0 };
      let start = 0;
      const count = () => void measured.quadrosEmMovimento++;
      void map.once('movestart', () => {
        start = performance.now();
        map.on('render', count);
        void map.once('moveend', () => {
          measured.duracaoMs = Math.round(performance.now() - start);
          map.off('render', count);
        });
      });
    },
    flight: () => measured,
    outOfView() {
      const { width, height } = map.getContainer().getBoundingClientRect();
      return cards.filter(({ localizacao: { ponto } }) => {
        const { x, y } = map.project([ponto.lon, ponto.lat]);
        return x < 0 || x > width || y < 0 || y > height;
      }).length;
    },
    tryEscape() {
      map.jumpTo({ center: [-43.2, -22.9], zoom: 3, pitch: 0 });
      const { lng, lat } = map.getCenter();
      return { pedido: [-43.2, -22.9, 3], obtido: [lng, lat, map.getZoom()] };
    },
    /** Menor altura da câmera sobre o chão nas encostas de Paranapiacaba, olhando de perto. */
    async clearance() {
      let lowest = Infinity;
      for (const zoom of [16, 17, 18]) {
        for (let bearing = 0; bearing < 360; bearing += 60) {
          map.jumpTo({ center: [-46.3045, -23.778], zoom, pitch: 75, bearing });
          await api.idle();
          lowest = Math.min(lowest, cameraHeight());
        }
      }
      return Math.round(lowest);
    },
    /** Rótulos na tela por camada do estilo (`via`, `poi`, `lugar`), sem repetir o nome. */
    labels() {
      const count: Record<string, number> = {};
      for (const id of map.getLayersOrder().filter((layer) => layer.startsWith('rotulo.'))) {
        const names = map
          .queryRenderedFeatures({ layers: [id] })
          .map((f) => String(f.properties.name));
        const kind = id.split('.')[1]!;
        count[kind] = (count[kind] ?? 0) + new Set(names).size;
      }
      return count;
    },
    renderedArea: () => map.queryRenderedFeatures({ layers: ['imoveis.area'] }).length > 0,
    renderedLots: () =>
      new Set(
        map
          .queryRenderedFeatures({ layers: ['imoveis.lote'] })
          .map((f) => JSON.stringify(f.geometry)),
      ).size,
    /** Prédios desenhados na tela com destaque: id, altura pedida e se é o selecionado. */
    highlightedBuildings() {
      const layers = map.getLayersOrder().filter((id) => id.startsWith('predio.volume.'));
      const found = new globalThis.Map<number, { altura: number | null; selecionado: boolean }>();
      for (const feature of map.queryRenderedFeatures({ layers })) {
        const state = feature.state as {
          destaque?: boolean;
          altura?: number;
          selecionado?: boolean;
        };
        if (!state.destaque) continue;
        found.set(Number(feature.id), {
          altura: state.altura === undefined ? null : Math.round(state.altura * 10) / 10,
          selecionado: !!state.selecionado,
        });
      }
      return [...found].map(([id, state]) => ({ id, ...state }));
    },
  };
  return api;
}
