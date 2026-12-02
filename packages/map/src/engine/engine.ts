// Ciclo de vida do mapa. Este módulo (e o MapLibre) só entra na página por `import()`.
import 'maplibre-gl/dist/maplibre-gl.css';

import type { QualityProfile } from '@imobiliary/shared/contracts';
import * as maplibre from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

import { createCamera } from '../camera/camera';
import { cameraState } from '../camera/view';
import { listingCoverage, loadCoverage, type Municipality, selectPackages } from '../coverage';
import { defaultQuality, qualitySettings } from '../quality';
import { createListingsLayer } from '../listings/layer';
import { maqueteTheme as theme } from '../style/maquete';
import {
  composeStyle,
  countryPackage,
  packageSources,
  RELIEF_LAYER,
  reliefVisibility,
  terrainOf,
  townPackage,
  TREES_LAYER,
  vectorUrl,
} from '../style/compose';
import { insertionPoint } from '../style/theme';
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

  // A vista inicial (carteira ou link direto) vale antes do primeiro quadro: nenhum tile à toa.
  const camera = createCamera(map, {
    props,
    settings: () => settings,
    coverage: manifest.municipios,
    towns: () => [...included.values()],
  });
  camera.update();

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
  const pins = createListingsLayer(map, props, {
    towns: () => [...included.values()].map(townPackage),
    sourceLayer: theme.buildingSourceLayer,
  });
  const qualityListeners = new Set<(profile: QualityProfile) => void>();

  function addTown(town: Municipality) {
    included.set(town.codigoIbge, town);
    for (const [id, source] of Object.entries(packageSources(tilesUrl, transport, town))) {
      map.addSource(id, source);
    }
    const layers = theme.packageLayers(townPackage(town), settings);
    for (const layer of layers) {
      map.addLayer(layer, insertionPoint(map.getLayersOrder(), layer.id));
    }
    immersion.applyHidden(buildings().slice(-1));
    pins.refreshBuildings();
  }

  function setQuality(profile: QualityProfile) {
    if (profile === quality) return;
    quality = profile;
    settings = qualitySettings(profile, devicePixelRatio);
    map.setMaxPitch(settings.maxPitch);
    map.setPixelRatio(settings.pixelRatio);
    map.setTerrain(terrainOf(settings));
    map.setLayoutProperty(RELIEF_LAYER, 'visibility', reliefVisibility(settings));
    // O tema só muda zoom e filtro entre perfis (prédios mais tarde, menos rótulos no celular).
    const packages = [...included.values()].map(townPackage);
    if (manifest.base) packages.push(countryPackage());
    for (const layer of packages.flatMap((pkg) => theme.packageLayers(pkg, settings))) {
      map.setLayerZoomRange(layer.id, layer.minzoom ?? 0, layer.maxzoom ?? 24);
      if ('filter' in layer) map.setFilter(layer.id, layer.filter);
    }
    // O tema devolve o contorno do destaque vazio: o filtro dele vem dos imóveis.
    pins.refreshBuildings();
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
      camera.update();
    },
    flyToListing: camera.flyToListing,
    fitPortfolio: camera.fitPortfolio,
    orbit: camera.orbit,
    // Sol por data: E05-09.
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
