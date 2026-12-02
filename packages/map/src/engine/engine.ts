// Ciclo de vida do mapa. Este módulo (e o MapLibre) só entra na página por `import()`.
import 'maplibre-gl/dist/maplibre-gl.css';

import type { QualityProfile } from '@imobiliary/shared/contracts';
import * as maplibre from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

import {
  cameraState,
  PORTFOLIO_MAX_ZOOM,
  PORTFOLIO_PADDING,
  portfolioBounds,
  START_BEARING,
} from '../camera/view';
import { listingCoverage, loadCoverage, type Municipality, selectPackages } from '../coverage';
import { defaultQuality, qualitySettings } from '../quality';
import { createListingsLayer } from '../listings/layer';
import { baseTheme as theme } from '../style/base';
import {
  composeStyle,
  packageSources,
  terrainOf,
  townPackage,
  TREES_LAYER,
  vectorUrl,
} from '../style/compose';
import { insertionPoint, SLOTS, slotOf } from '../style/theme';
import type { MapViewComponentProps, MapViewRef } from '../types';
import { immersionApi } from './immersion-api';
import { registerPmtiles } from './pmtiles';
import { registerTerrain } from './terrain';

maplibre.setWorkerUrl(workerUrl);

export interface EngineOptions {
  container: HTMLElement;
  /** Sempre as propriedades mais recentes do componente. */
  props: () => MapViewComponentProps;
  signal: AbortSignal;
}

export interface Engine extends MapViewRef {
  readonly map: maplibre.Map;
  /** Aplica as propriedades que mudaram. */
  update(): void;
  destroy(): void;
}

/** `null` = nada a desenhar (carteira sem pacote 3D e sem base 2D) ou montagem cancelada. */
export async function createEngine({
  container,
  props,
  signal,
}: EngineOptions): Promise<Engine | null> {
  const { tilesUrl, transport = 'xyz' } = props();
  const manifest = await loadCoverage(tilesUrl, signal);
  if (transport === 'pmtiles') await registerPmtiles();
  if (signal.aborted) return null;

  const initial = props();
  initial.onCoverage?.(listingCoverage(manifest, initial.listings));
  const towns = selectPackages(manifest, initial.listings, initial.mode);
  if (!towns.length && !manifest.base) return null;

  let quality: QualityProfile = initial.quality ?? defaultQuality();
  let requested = initial.quality;
  let settings = qualitySettings(quality, devicePixelRatio);
  const included = new Map<string, Municipality>(towns.map((town) => [town.codigoIbge, town]));
  const buildings = () =>
    [...included.values()].map((town) => ({
      source: townPackage(town).buildingSource!,
      sourceLayer: theme.buildingSourceLayer,
    }));
  const trees = () =>
    [...included.values()].flatMap(({ arquivos: { arvores } }) =>
      arvores ? [{ url: vectorUrl(tilesUrl, transport, arvores), sourceLayer: TREES_LAYER }] : [],
    );

  const terrain = registerTerrain(tilesUrl, manifest.municipios);
  const bounds = portfolioBounds(initial.listings, towns);
  let map: maplibre.Map;
  try {
    map = new maplibre.Map({
      container,
      style: composeStyle({
        theme,
        tilesUrl,
        transport,
        base: manifest.base,
        towns,
        terrain: terrain.source,
        settings,
      }),
      ...(bounds && {
        bounds,
        fitBoundsOptions: {
          padding: PORTFOLIO_PADDING,
          maxZoom: PORTFOLIO_MAX_ZOOM,
          pitch: settings.terrainExaggeration === null ? 0 : 55,
          bearing: START_BEARING,
        },
      }),
      maxPitch: settings.maxPitch,
      pixelRatio: settings.pixelRatio,
      canvasContextAttributes: { antialias: settings.antialias },
      attributionControl: { compact: true, customAttribution: manifest.atribuicoes },
      fadeDuration: 150,
    });
  } catch (error) {
    terrain.release();
    throw error;
  }

  const destroy = () => {
    map.remove();
    terrain.release();
  };
  // "Interativo" = primeiro repouso: tudo o que está na vista desenhado, relevo inclusive.
  map.once('idle', () => props().onReady?.());
  map.on('moveend', () => props().onCamera?.(cameraState(map)));

  // Fontes, camadas e `feature-state` só depois do estilo carregado.
  await new Promise<void>((resolve, reject) => {
    const fail = ({ error }: maplibre.ErrorEvent) =>
      reject(new Error('Estilo do mapa inválido', { cause: error }));
    map.once('error', fail);
    map.once('style.load', () => {
      map.off('error', fail);
      resolve();
    });
    signal.addEventListener('abort', () => resolve(), { once: true });
  }).catch((error: unknown) => {
    destroy();
    throw error;
  });
  if (signal.aborted) {
    destroy();
    return null;
  }

  const immersion = immersionApi(map, { buildings, trees });
  const pins = createListingsLayer(map, props);
  const qualityListeners = new Set<(profile: QualityProfile) => void>();

  function addTown(town: Municipality) {
    included.set(town.codigoIbge, town);
    for (const [id, source] of Object.entries(packageSources(tilesUrl, transport, town))) {
      map.addSource(id, source);
    }
    const layers = theme.packageLayers(townPackage(town), settings.buildingMinZoom);
    for (const layer of layers) {
      map.addLayer(layer, insertionPoint(map.getLayersOrder(), layer.id));
    }
    immersion.applyHidden(buildings().slice(-1));
  }

  function setQuality(profile: QualityProfile) {
    if (profile === quality) return;
    quality = profile;
    settings = qualitySettings(profile, devicePixelRatio);
    map.setMaxPitch(settings.maxPitch);
    map.setPixelRatio(settings.pixelRatio);
    map.setTerrain(terrainOf(settings));
    for (const id of map.getLayersOrder()) {
      if (slotOf(id) === SLOTS.indexOf('predio')) {
        map.setLayerZoomRange(id, settings.buildingMinZoom, 24);
      }
    }
    for (const listener of qualityListeners) listener(profile);
  }

  return {
    map,
    update() {
      const next = props();
      if (next.quality !== requested) {
        requested = next.quality;
        setQuality(requested ?? defaultQuality());
      }
      // Um município novo na carteira entra sem remontar o mapa.
      for (const town of selectPackages(manifest, next.listings, next.mode)) {
        if (!included.has(town.codigoIbge)) addTown(town);
      }
      pins.update();
    },
    fitPortfolio() {
      const target = portfolioBounds(props().listings, [...included.values()]);
      if (target) {
        map.fitBounds(target, { padding: PORTFOLIO_PADDING, maxZoom: PORTFOLIO_MAX_ZOOM });
      }
    },
    // Voo até o imóvel e "girar em volta": E05-05. Sol por data: E05-09.
    flyToListing: () => {},
    orbit: () => {},
    setSunTime: () => {},
    setQuality,
    registerImmersion: immersion.registerImmersion,
    setFocusBuildings: immersion.setFocusBuildings,
    getSunDirection: () => theme.sun,
    onQualityChange(listener) {
      qualityListeners.add(listener);
      return () => void qualityListeners.delete(listener);
    },
    destroy() {
      qualityListeners.clear();
      pins.destroy();
      destroy();
    },
  };
}
