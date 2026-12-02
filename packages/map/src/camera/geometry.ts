// Contas da câmera (E05-05), sem mapa: distância por tipo, duração do voo e limites.
import type { GeoPoint, ListingCard, ListingType } from '@imobiliary/shared/contracts';

import { type Bbox, unionBbox } from '../coverage';
import { areaRadius } from '../listings/data';

/** Inclinação ao abrir um imóvel (§9.8: 55–60°). */
export const LISTING_PITCH = 58;
export const LISTING_DISTANCE_M: Record<ListingType, number> = {
  casa: 320,
  sobrado: 320,
  terreno: 320,
  apartamento: 400,
  comercial: 400,
};
/** Folga em volta da área navegável, em graus (cerca de 10 km). */
export const LIMIT_MARGIN_DEG = 0.1;

const METERS_PER_DEGREE = 111_320;
const EARTH_M = 2 * Math.PI * 6_371_008.8;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * Distância da câmera ao imóvel. Fora do nível exato ela recua até a área caber na tela: de
 * perto, o círculo cobriria tudo e sugeriria uma precisão que não existe.
 */
export const cameraDistanceM = (listing: ListingCard) =>
  Math.max(LISTING_DISTANCE_M[listing.tipo], 3 * (areaRadius(listing) ?? 0));

/** Zoom em que a câmera fica a essa distância do alvo (tiles de 512 px do MapLibre). */
export function zoomForDistance(
  distanceM: number,
  latitude: number,
  viewportHeight: number,
  fovDegrees: number,
): number {
  const distancePx = viewportHeight / 2 / Math.tan(radians(fovDegrees) / 2);
  const metersPerPixel = distanceM / distancePx;
  return Math.log2((EARTH_M * Math.cos(radians(latitude))) / (512 * metersPerPixel));
}

export const groundDistanceM = (from: GeoPoint, to: GeoPoint) =>
  METERS_PER_DEGREE *
  Math.hypot(to.lat - from.lat, (to.lon - from.lon) * Math.cos(radians(from.lat)));

/** Cresce com o caminho e com a mudança de zoom, entre um toque e três segundos. */
export const flightMs = (distanceM: number, zoomChange: number) =>
  Math.round(
    Math.min(3000, 600 + 350 * Math.log2(1 + distanceM / 300) + 120 * Math.abs(zoomChange)),
  );

/** Até onde se navega: a cobertura e a carteira, com folga. */
export function navigationBounds(
  coverage: readonly Bbox[],
  listings: readonly ListingCard[],
): Bbox | null {
  const points = listings.map(({ localizacao: { ponto } }): Bbox => {
    return [ponto.lon, ponto.lat, ponto.lon, ponto.lat];
  });
  const area = unionBbox([...coverage, ...points]);
  if (!area) return null;
  const [west, south, east, north] = area;
  const margin = LIMIT_MARGIN_DEG;
  return [west - margin, south - margin, east + margin, north + margin];
}
