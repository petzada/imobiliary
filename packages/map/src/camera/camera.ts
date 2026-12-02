// Movimentos da câmera (E05-05; RF-14, RF-22, RF-34, RNF-41): voo ao imóvel sem escondê-lo sob a
// ficha, enquadrar a carteira, girar em volta, limites e corte no lugar do voo com
// `prefers-reduced-motion`. A câmera não entra no relevo: o MapLibre a levanta sozinho.
import type { ListingCard } from '@imobiliary/shared/contracts';
import type { EaseToOptions, Map } from 'maplibre-gl';

import type { Municipality } from '../coverage';
import type { QualitySettings } from '../quality';
import type { MapViewComponentProps } from '../types';
import {
  cameraDistanceM,
  flightMs,
  groundDistanceM,
  LISTING_PITCH,
  navigationBounds,
  zoomForDistance,
} from './geometry';
import { PORTFOLIO_MAX_ZOOM, PORTFOLIO_PADDING, portfolioBounds, START_BEARING } from './view';

export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Um terço de volta por vez, 24 s a volta inteira. */
const ORBIT_STEP_DEG = 120;
const ORBIT_STEP_MS = 8000;
/** A vista inclinada alcança além do retângulo calculado de cima: um pouco mais de folga. */
const PITCHED_ZOOM_SLACK = 0.25;

export interface CameraContext {
  props: () => MapViewComponentProps;
  settings: () => QualitySettings;
  coverage: readonly Municipality[];
  /** Pacotes incluídos no estilo. */
  towns: () => readonly Municipality[];
}

export function createCamera(map: Map, { props, settings, coverage, towns }: CameraContext) {
  /** Antes do primeiro repouso tudo é corte: o link direto já abre no lugar (RF-14). */
  let arrived = false;
  let touched = false;
  let selected: string | null = null;
  let listings: readonly ListingCard[] | null = null;
  let orbit: { run: number; goal: number } | null = null;
  let runs = 0;

  map.once('idle', () => (arrived = true));
  map.on('movestart', (event) => {
    if (event.originalEvent) touched = true;
  });

  const find = (id: string | null | undefined) =>
    props().listings.find((listing) => listing.id === id);
  const pitch = (wanted: number) =>
    settings().terrainExaggeration === null ? 0 : Math.min(wanted, settings().maxPitch);
  const covered = () => {
    const { top = 0, right = 0, bottom = 0, left = 0 } = props().cameraPadding ?? {};
    return { top, right, bottom, left };
  };

  function stopOrbit() {
    if (!orbit) return;
    orbit = null;
    map.stop();
  }

  function move(options: EaseToOptions & { center: [number, number]; zoom: number }) {
    if (!arrived || prefersReducedMotion()) {
      map.easeTo({ ...options, duration: 0 });
      return;
    }
    const from = map.getCenter();
    const [lon, lat] = options.center;
    const distance = groundDistanceM({ lat: from.lat, lon: from.lng }, { lat, lon });
    map.flyTo({ ...options, duration: flightMs(distance, options.zoom - map.getZoom()) });
  }

  function flyToListing(id: string) {
    const listing = find(id);
    if (!listing) return;
    stopOrbit();
    const { lat, lon } = listing.localizacao.ponto;
    const { top, right, bottom, left } = covered();
    move({
      center: [lon, lat],
      zoom: zoomForDistance(
        cameraDistanceM(listing),
        lat,
        map.getContainer().clientHeight,
        map.getVerticalFieldOfView(),
      ),
      pitch: pitch(LISTING_PITCH),
      bearing: arrived ? map.getBearing() : START_BEARING,
      // O alvo vai para o meio do que sobra fora da ficha e dos painéis.
      offset: [(left - right) / 2, (top - bottom) / 2],
    });
  }

  function fitPortfolio() {
    const bounds = portfolioBounds(props().listings, towns());
    if (!bounds) return;
    stopOrbit();
    const { clientWidth, clientHeight } = map.getContainer();
    const base = Math.min(PORTFOLIO_PADDING, clientWidth / 8);
    const panels = covered();
    // Painéis que quase tomam a tela não entram na conta, ou nada caberia.
    const wide = panels.left + panels.right < clientWidth * 0.7;
    const tall = panels.top + panels.bottom < clientHeight * 0.7;
    const target = map.cameraForBounds(bounds, {
      padding: {
        top: base + (tall ? panels.top : 0),
        bottom: base + (tall ? panels.bottom : 0),
        left: base + (wide ? panels.left : 0),
        right: base + (wide ? panels.right : 0),
      },
      maxZoom: PORTFOLIO_MAX_ZOOM,
      bearing: arrived ? map.getBearing() : START_BEARING,
    });
    if (!target?.center || target.zoom === undefined) return;
    const { lng, lat } = target.center as { lng: number; lat: number };
    const tilt = pitch(55);
    move({
      center: [lng, lat],
      zoom: target.zoom - (tilt ? PITCHED_ZOOM_SLACK : 0),
      bearing: target.bearing,
      pitch: tilt,
    });
  }

  /** O imóvel selecionado, se estiver à vista; senão o centro. */
  function orbitCenter(): [number, number] {
    const ponto = find(selected)?.localizacao.ponto;
    if (ponto && map.getBounds().contains([ponto.lon, ponto.lat])) return [ponto.lon, ponto.lat];
    const { lng, lat } = map.getCenter();
    return [lng, lat];
  }

  function orbitStep(run: number, around: [number, number]) {
    const goal = map.getBearing() + ORBIT_STEP_DEG;
    orbit = { run, goal };
    map.easeTo(
      { bearing: goal, around, duration: ORBIT_STEP_MS, easing: (t) => t },
      { orbit: run },
    );
  }

  /** Gira até ser chamado de novo ou o visitante tocar no mapa (RF-34). */
  function toggleOrbit() {
    if (orbit) return stopOrbit();
    const around = orbitCenter();
    if (prefersReducedMotion()) {
      // Sem animação: cada pedido mostra o imóvel de outro lado.
      map.easeTo({ bearing: map.getBearing() + 90, around, duration: 0 });
      return;
    }
    orbitStep(++runs, around);
  }

  map.on('moveend', (event) => {
    if (!orbit || (event as { orbit?: number }).orbit !== orbit.run) return;
    const left = ((((orbit.goal - map.getBearing()) % 360) + 540) % 360) - 180;
    // Parou antes do fim: foi um gesto, o giro acaba.
    if (Math.abs(left) > 1) orbit = null;
    else orbitStep(orbit.run, orbitCenter());
  });

  function update() {
    const next = props();
    if (next.listings !== listings) {
      const first = listings === null || listings.length === 0;
      listings = next.listings;
      const bounds = navigationBounds(
        coverage.map((town) => town.bbox),
        listings,
      );
      map.setMaxBounds(bounds ?? undefined);
      // A vista inicial e a carteira que chega depois, se ninguém mexeu no mapa (RF-02).
      if (first && !touched && !find(next.selectedId)) fitPortfolio();
    }
    const wanted = next.selectedId ?? null;
    if (wanted === selected) return;
    if (wanted === null) {
      stopOrbit();
      selected = null;
    } else if (find(wanted)) {
      selected = wanted;
      flyToListing(wanted);
    }
  }

  return { update, flyToListing, fitPortfolio, orbit: toggleOrbit };
}
