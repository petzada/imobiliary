// Vista inicial (a carteira, RF-02) e o estado da câmera publicado em `onCamera`.
import type { CameraState, ListingCard } from '@imobiliary/shared/contracts';
import type { Map } from 'maplibre-gl';

import { type Bbox, type Municipality, unionBbox } from '../coverage';

export const PORTFOLIO_PADDING = 64;
export const PORTFOLIO_MAX_ZOOM = 16;
export const START_BEARING = -20;

/** A carteira; sem imóveis, a área dos pacotes. */
export function portfolioBounds(
  listings: readonly ListingCard[],
  towns: readonly Municipality[],
): Bbox | null {
  const points = listings.map(({ localizacao: { ponto } }): Bbox => {
    return [ponto.lon, ponto.lat, ponto.lon, ponto.lat];
  });
  return unionBbox(points.length ? points : towns.map((town) => town.bbox));
}

export function cameraState(map: Map): CameraState {
  const { lat, lng } = map.getCenter();
  return {
    centro: { lat, lon: lng },
    zoom: map.getZoom(),
    inclinacao: map.getPitch(),
    rumo: (map.getBearing() + 360) % 360,
  };
}
