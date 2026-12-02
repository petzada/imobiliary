// Dos cards públicos às feições do mapa (§9.5). Só usa o ponto publicado.
import type { ListingCard } from '@imobiliary/shared/contracts';
import { formatPriceShort, LISTING_STATUS_LABELS } from '@imobiliary/shared/format';
import { type PinKind, pinImage, type PinState } from '@imobiliary/ui/pins';
import type { GeoJSONSourceSpecification } from 'maplibre-gl';

export type Data = Exclude<GeoJSONSourceSpecification['data'], string>;

export const pinKind = ({ tipo }: ListingCard): PinKind =>
  tipo === 'apartamento' || tipo === 'comercial' ? 'apartamento' : 'casa';

export const pinState = ({ finalidade }: ListingCard): PinState => finalidade;

/** Vendido e alugado ficam sem preço (D21): o pin diz a situação. */
export const pinLabel = ({ preco, finalidade, status }: ListingCard): string =>
  preco === null ? LISTING_STATUS_LABELS[status] : formatPriceShort(preco, finalidade);

/** Marca de um imóvel na lista de chaves do grupo. */
export const clusterKey = (featureId: number) => `|${featureId}|`;

/** O id da feição é a posição + 1: menor que qualquer id de grupo do supercluster. */
export function listingFeatures(
  listings: readonly ListingCard[],
  isActive: (listing: ListingCard) => boolean,
): Data {
  return {
    type: 'FeatureCollection',
    features: listings.map((listing, index) => ({
      type: 'Feature',
      id: index + 1,
      geometry: {
        type: 'Point',
        coordinates: [listing.localizacao.ponto.lon, listing.localizacao.ponto.lat],
      },
      properties: {
        chave: clusterKey(index + 1),
        ativo: isActive(listing) ? 1 : 0,
        icone: pinImage(pinKind(listing), pinState(listing)),
        rotulo: pinLabel(listing),
      },
    })),
  };
}

/** No nível rua o ponto é o meio do trecho: a área cobre o trecho, não um endereço. */
export const STREET_AREA_M = 100;

/** Raio da área mostrada no lugar do ponto exato (RF-24); `null` no nível exata. */
export function areaRadius({ localizacao }: ListingCard): number | null {
  if (localizacao.nivel === 'aproximada') return localizacao.raioM;
  return localizacao.nivel === 'rua' ? STREET_AREA_M : null;
}

const METERS_PER_DEGREE = 111_320;

/** Meio lado do lote marcado no ponto de quem não tem prédio associado. */
export const LOT_HALF_SIDE_M = 7;

/** Lotes dos imóveis exatos sem prédio (RF-24). */
export function lotFeatures(lots: readonly ListingCard[], selectedId: string | null): Data {
  return {
    type: 'FeatureCollection',
    features: lots.map((listing) => {
      const { lat, lon } = listing.localizacao.ponto;
      const dy = LOT_HALF_SIDE_M / METERS_PER_DEGREE;
      const dx = dy / Math.cos((lat * Math.PI) / 180);
      const corners = [
        [lon - dx, lat - dy],
        [lon + dx, lat - dy],
        [lon + dx, lat + dy],
        [lon - dx, lat + dy],
        [lon - dx, lat - dy],
      ];
      return {
        type: 'Feature',
        properties: { selecionado: listing.id === selectedId ? 1 : 0 },
        geometry: { type: 'Polygon', coordinates: [corners] },
      };
    }),
  };
}

export function areaFeatures(listing: ListingCard | undefined): Data {
  const radius = listing ? areaRadius(listing) : null;
  if (!listing || radius === null) return { type: 'FeatureCollection', features: [] };
  const { lat, lon } = listing.localizacao.ponto;
  const ring = Array.from({ length: 65 }, (_, step) => {
    const angle = ((step % 64) / 64) * 2 * Math.PI;
    return [
      lon + (radius * Math.cos(angle)) / (METERS_PER_DEGREE * Math.cos((lat * Math.PI) / 180)),
      lat + (radius * Math.sin(angle)) / METERS_PER_DEGREE,
    ];
  });
  return {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } },
    ],
  };
}
