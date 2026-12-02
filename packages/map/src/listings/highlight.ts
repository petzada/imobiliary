// Destaque do imóvel de nível exato (RF-24, E05-06): o prédio do `buildingRef` fica azul, contornado
// e com a altura informada pelo corretor; sem prédio associado, o lote é marcado no ponto. Nos
// níveis rua e aproximado nada é destacado (RNF-20). Só `feature-state`: o estilo é do tema.
import type { ListingCard } from '@imobiliary/shared/contracts';
import type { Map, MapGeoJSONFeature } from 'maplibre-gl';

import { buildingFeatureId } from '../buildings';
import { outlineFilter, outlineLayer, type PackageRef, volumeLayer } from '../style/theme';

/** Altura de um pavimento (§9.8). */
export const FLOOR_HEIGHT_M = 3.1;
/** Passo, em px, da procura pela base do prédio clicado. */
const PROBE_STEP_PX = 6;
const EARTH_M = 40_075_017;

/** Quantos px de tela uma altura ocupa no centro da vista inclinada. */
export function screenHeight(heightM: number, latitude: number, zoom: number, pitch: number) {
  const metersPerPixel = (EARTH_M * Math.cos((latitude * Math.PI) / 180)) / (512 * 2 ** zoom);
  return (heightM * Math.sin((pitch * Math.PI) / 180)) / metersPerPixel;
}

export interface BuildingHighlight {
  /** Quem o clique no prédio abre. */
  listingId: string;
  /** `null` = sem pavimentos informados: vale a altura do tile. */
  alturaM: number | null;
  selecionado: boolean;
}

/** Id da feição do prédio associado; `null` fora do nível exato ou sem prédio. */
export function associatedBuilding({ localizacao }: ListingCard): number | null {
  if (localizacao.nivel !== 'exata' || !localizacao.buildingRef) return null;
  return buildingFeatureId(localizacao.buildingRef);
}

/**
 * O que destacar: quem passa no filtro, e o selecionado mesmo que não passe. No mesmo prédio, o
 * selecionado responde pelo clique e vale a maior altura.
 */
export function listingHighlights(
  listings: readonly ListingCard[],
  passes: (index: number) => boolean,
  selectedId: string | null,
) {
  const buildings = new globalThis.Map<number, BuildingHighlight>();
  const lots: ListingCard[] = [];
  listings.forEach((listing, index) => {
    if (listing.localizacao.nivel !== 'exata') return;
    const selecionado = listing.id === selectedId;
    if (!selecionado && !passes(index)) return;
    const feature = associatedBuilding(listing);
    if (feature === null) return void lots.push(listing);
    const alturaM = listing.pavimentos === null ? null : listing.pavimentos * FLOOR_HEIGHT_M;
    const other = buildings.get(feature);
    const heights = [alturaM, other?.alturaM ?? null].filter((height) => height !== null);
    buildings.set(feature, {
      listingId: other && !selecionado ? other.listingId : listing.id,
      alturaM: heights.length ? Math.max(...heights) : null,
      selecionado: selecionado || (other?.selecionado ?? false),
    });
  });
  return { buildings, lots };
}

/** Chaves próprias: `foco`, da imersão, mora no mesmo `feature-state` e não é tocada aqui. */
const KEYS = ['destaque', 'selecionado', 'altura'] as const;

/** Onde estão os prédios no estilo. */
export interface BuildingGround {
  /** Pacotes de município incluídos. */
  towns: () => readonly PackageRef[];
  /** Camada de prédios dentro do tile. */
  sourceLayer: string;
}

export function createBuildingHighlight(map: Map, { towns, sourceLayer }: BuildingGround) {
  let applied = new globalThis.Map<number, BuildingHighlight>();
  /** Prédios que podem ser destacados: o filtro do contorno só muda com a carteira. */
  let candidates: number[] = [];

  const sources = () =>
    towns().flatMap(({ buildingSource }) =>
      buildingSource ? [{ source: buildingSource, sourceLayer }] : [],
    );

  function states() {
    for (const [id, { alturaM, selecionado }] of applied) {
      for (const source of sources()) {
        const target = { ...source, id };
        map.setFeatureState(target, { destaque: true, selecionado });
        if (alturaM === null) map.removeFeatureState(target, 'altura');
        else map.setFeatureState(target, { altura: alturaM });
      }
    }
  }

  function outlines() {
    for (const town of towns()) map.setFilter(outlineLayer(town.id), outlineFilter(candidates));
  }

  const layers = () => (applied.size ? towns().map((town) => volumeLayer(town.id)) : []);
  const heightOf = (feature: MapGeoJSONFeature) =>
    applied.get(Number(feature.id))?.alturaM ?? Number(feature.properties.render_height ?? 6);
  const pixels = (heightM: number) =>
    screenHeight(heightM, map.getCenter().lat, map.getZoom(), map.getPitch());

  /**
   * Com relevo, a consulta do MapLibre 6.20 só acerta o volume perto da base. Para um clique mais
   * acima, desce a coluna da tela até a base de um destacado que seja alto o bastante.
   */
  function below({ x, y }: { x: number; y: number }) {
    if (!applied.size || !map.getTerrain()) return undefined;
    const known = [...applied.values()].map(({ alturaM }) => alturaM ?? 0);
    const reach = pixels(Math.max(...known, 20));
    for (let down = PROBE_STEP_PX; down <= reach; down += PROBE_STEP_PX) {
      const [hit] = map.queryRenderedFeatures([x, y + down], { layers: layers() });
      const found = hit && applied.get(Number(hit.id));
      if (found && down <= pixels(heightOf(hit))) return found.listingId;
    }
    return undefined;
  }

  return {
    below,
    update(listings: readonly ListingCard[], next: globalThis.Map<number, BuildingHighlight>) {
      for (const id of applied.keys()) {
        if (next.has(id)) continue;
        for (const source of sources()) {
          for (const key of KEYS) map.removeFeatureState({ ...source, id }, key);
        }
      }
      applied = next;
      states();
      const wanted = [...new Set(listings.map(associatedBuilding))]
        .filter((id) => id !== null)
        .sort((a, b) => a - b);
      if (wanted.join() === candidates.join()) return;
      candidates = wanted;
      outlines();
    },
    /** Um pacote que entrou, ou um estilo reaplicado, herda o destaque. */
    refresh() {
      states();
      outlines();
    },
    /** Camadas a consultar sob o cursor; nenhuma quando não há o que destacar. */
    layers,
    listingAt: (featureId: unknown) => applied.get(Number(featureId))?.listingId,
  };
}
