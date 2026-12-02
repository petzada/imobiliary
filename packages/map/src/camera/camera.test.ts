// @vitest-environment jsdom
// Decisões da câmera contra um mapa falso; voo, limites e relevo são provados em `lab/camera.mjs`.
import { toListingCard } from '@imobiliary/shared/contracts';
import { demoListings } from '@imobiliary/shared/stubs';
import type { Map } from 'maplibre-gl';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { qualitySettings } from '../quality';
import { manifestFixture } from '../test/fixtures';
import type { MapViewComponentProps } from '../types';
import { createCamera } from './camera';
import {
  cameraDistanceM,
  flightMs,
  LIMIT_MARGIN_DEG,
  navigationBounds,
  zoomForDistance,
} from './geometry';

const cards = demoListings.map(toListingCard);
const byId = (id: string) => cards.find((card) => card.id === id)!;
const towns = manifestFixture().municipios;

function fakeMap() {
  const handlers: Record<string, ((event: Record<string, unknown>) => void)[]> = {};
  let bearing = 0;
  const map = {
    on: (type: string, handler: (typeof handlers)[string][number]) =>
      (handlers[type] ??= []).push(handler),
    once: (type: string, handler: (typeof handlers)[string][number]) =>
      (handlers[type] ??= []).push(handler),
    easeTo: vi.fn(),
    flyTo: vi.fn(),
    stop: vi.fn(),
    setMaxBounds: vi.fn(),
    getCenter: () => ({ lat: -23.66, lng: -46.53 }),
    getZoom: () => 14,
    getBearing: () => bearing,
    setBearingNow: (value: number) => (bearing = value),
    getBounds: () => ({ contains: () => true }),
    getVerticalFieldOfView: () => 36.87,
    getContainer: () => ({ clientWidth: 1536, clientHeight: 864 }),
    cameraForBounds: vi.fn(() => ({ center: { lng: -46.53, lat: -23.66 }, zoom: 14, bearing: 0 })),
  };
  const fire = (type: string, event: Record<string, unknown> = {}) =>
    handlers[type]?.forEach((handler) => handler(event));
  return { map, fire };
}

let props: MapViewComponentProps;
let reduced = false;
beforeEach(() => {
  reduced = false;
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  props = { mode: 'vitrine', listings: cards, tilesUrl: 'http://tiles.test' };
});

function mounted(initial: Partial<MapViewComponentProps> = {}) {
  props = { ...props, ...initial };
  const fake = fakeMap();
  const camera = createCamera(fake.map as unknown as Map, {
    props: () => props,
    settings: () => qualitySettings('alto'),
    coverage: towns,
    towns: () => towns,
  });
  camera.update();
  const apply = (next: Partial<MapViewComponentProps>) => {
    props = { ...props, ...next };
    camera.update();
  };
  return { ...fake, camera, apply };
}

describe('contas da câmera', () => {
  it('distância por tipo: casa 320 m, apartamento 400 m, área aproximada inteira na tela', () => {
    expect(cameraDistanceM(byId('h4'))).toBe(320);
    expect(cameraDistanceM(byId('a2'))).toBe(400);
    expect(cameraDistanceM(byId('a1'))).toBe(1200);
    const zoom = zoomForDistance(400, -23.65, 864, 36.87);
    expect(zoom).toBeGreaterThan(17.5);
    expect(zoom).toBeLessThan(18);
    expect(zoomForDistance(320, -23.65, 864, 36.87)).toBeGreaterThan(zoom);
  });

  it('voo mais longo demora mais, com teto', () => {
    expect(flightMs(200, 0)).toBeLessThan(flightMs(5000, 0));
    expect(flightMs(5000, 0)).toBeLessThan(flightMs(5000, 4));
    expect(flightMs(0, 0)).toBe(600);
    expect(flightMs(1e7, 10)).toBe(3000);
  });

  it('limites: cobertura mais carteira, com margem', () => {
    const outside = {
      ...byId('a1'),
      localizacao: { ...byId('a1').localizacao, ponto: { lat: -22.9, lon: -47.06 } },
    };
    const bounds = navigationBounds([towns[0]!.bbox], [outside])!;
    const [west, south, east] = towns[0]!.bbox;
    expect(bounds).toEqual([
      -47.06 - LIMIT_MARGIN_DEG,
      south - LIMIT_MARGIN_DEG,
      east + LIMIT_MARGIN_DEG,
      -22.9 + LIMIT_MARGIN_DEG,
    ]);
    expect(west).toBeGreaterThan(-47);
    expect(navigationBounds([], [])).toBeNull();
  });
});

describe('câmera', () => {
  it('link direto abre no imóvel sem animação de entrada (RF-14)', () => {
    const { map } = mounted({ selectedId: 'a2' });
    expect(map.flyTo).not.toHaveBeenCalled();
    const { lon, lat } = byId('a2').localizacao.ponto;
    expect(map.easeTo).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ center: [lon, lat], pitch: 58, duration: 0 }),
    );
    expect(map.setMaxBounds).toHaveBeenCalledOnce();
  });

  it('voa até o selecionado depois de pronto, desviando da ficha', () => {
    const { map, fire, apply } = mounted();
    fire('idle');
    apply({ selectedId: 'h4', cameraPadding: { right: 400 } });
    const [options] = map.flyTo.mock.lastCall as [Record<string, unknown>];
    expect(options).toMatchObject({ pitch: 58, offset: [-200, 0] });
    expect(options.duration).toBeGreaterThan(600);
    apply({ selectedId: 'h4' });
    expect(map.flyTo).toHaveBeenCalledOnce();
  });

  it('com `prefers-reduced-motion` o voo vira corte e o giro, um salto (RNF-41)', () => {
    reduced = true;
    const { map, fire, camera, apply } = mounted();
    fire('idle');
    apply({ selectedId: 'h4' });
    camera.fitPortfolio();
    camera.orbit();
    expect(map.flyTo).not.toHaveBeenCalled();
    for (const [options] of map.easeTo.mock.calls) expect(options).toMatchObject({ duration: 0 });
    expect(map.easeTo.mock.lastCall![0]).toMatchObject({ bearing: 90 });
  });

  it('enquadra a carteira com a margem dos painéis', () => {
    const { map, fire, camera } = mounted({ cameraPadding: { left: 360 } });
    fire('idle');
    camera.fitPortfolio();
    expect(map.cameraForBounds).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ padding: { top: 64, bottom: 64, left: 424, right: 64 } }),
    );
    expect(map.flyTo.mock.lastCall![0]).toMatchObject({ pitch: 55, zoom: 13.75 });
  });

  it('gira em volta do selecionado até pedir de novo ou o visitante tocar', () => {
    const { map, fire, camera } = mounted({ selectedId: 'a2' });
    fire('idle');
    map.easeTo.mockClear();
    camera.orbit();
    const { lon, lat } = byId('a2').localizacao.ponto;
    expect(map.easeTo.mock.lastCall).toEqual([
      expect.objectContaining({ bearing: 120, around: [lon, lat] }),
      { orbit: 1 },
    ]);
    map.setBearingNow(120);
    fire('moveend', { orbit: 1 });
    expect(map.easeTo).toHaveBeenCalledTimes(2);
    map.setBearingNow(150);
    fire('moveend', { orbit: 1 });
    expect(map.easeTo).toHaveBeenCalledTimes(2);
    camera.orbit();
    camera.orbit();
    expect(map.stop).toHaveBeenCalled();
  });
});
