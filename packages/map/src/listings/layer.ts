// Imóveis no mapa (RF-21, RF-22, RF-24): fonte agrupada, estados, grupo que aproxima, um único
// marcador HTML (o selecionado), a área de quem não mostra o ponto exato e o destaque de quem
// mostra.
import type { Point } from 'geojson';
import type { ListingCard } from '@imobiliary/shared/contracts';
import { PIN_SPRITE_ID, PIN_SPRITE_PATH } from '@imobiliary/ui/pins';
import { type GeoJSONSource, type Map, type MapMouseEvent, Marker } from 'maplibre-gl';

import type { MapViewComponentProps } from '../types';
import { areaFeatures, clusterKey, listingFeatures, lotFeatures, pinLabel } from './data';
import { matchesFilters } from './filters';
import { type BuildingGround, createBuildingHighlight, listingHighlights } from './highlight';
import {
  AREA,
  CLUSTER_MAX_ZOOM,
  CLUSTER_RADIUS_PX,
  LAYERS,
  listingColors,
  listingLayers,
  LISTINGS,
  LOT,
} from './style';

const MARKER_STYLE = [
  'padding:7px 12px',
  'border:2px solid var(--color-surface,#fff)',
  'border-radius:var(--radius-pill,24px)',
  'background:var(--color-action,#0096f7)',
  'color:var(--color-on-action,#000)',
  'font:600 13px/1.2 var(--font-sans,sans-serif)',
  'box-shadow:var(--shadow-sm,0 2px 4px #0003)',
  'white-space:nowrap',
  'cursor:pointer',
  'z-index:1',
].join(';');

/** No nível exato o marcador fica logo abaixo do ponto: no centro, ele taparia o prédio. */
const BELOW_PX = 18;

export function createListingsLayer(
  map: Map,
  props: () => MapViewComponentProps,
  ground: BuildingGround,
) {
  const sprite = new URL(props().spriteUrl ?? PIN_SPRITE_PATH, location.href).href;
  map.addSprite(PIN_SPRITE_ID, sprite);
  map.addSource(LISTINGS, {
    type: 'geojson',
    data: listingFeatures([], () => true),
    cluster: true,
    clusterRadius: CLUSTER_RADIUS_PX,
    clusterMaxZoom: CLUSTER_MAX_ZOOM,
    clusterProperties: {
      // Quem está no grupo (para o destaque) e quantos passam no filtro.
      chaves: ['concat', ['get', 'chave']],
      ativos: ['+', ['get', 'ativo']],
    },
  });
  map.addSource(AREA, { type: 'geojson', data: areaFeatures(undefined) });
  map.addSource(LOT, { type: 'geojson', data: lotFeatures([], null) });
  const buildings = createBuildingHighlight(map, ground);
  for (const layer of listingLayers(listingColors(map.getContainer()))) map.addLayer(layer);

  let listings: readonly ListingCard[] = [];
  let positions = new globalThis.Map<string, number>();
  let active: boolean[] = [];
  let filtersKey = '';
  let selected: string | null = null;
  let marker: Marker | null = null;
  let pointer: string | null = null;
  let highlighted: number[] = [];
  /** Os lotes desenhados, para não refazer os dados à toa. */
  let lotsKey = '';

  const source = () => map.getSource<GeoJSONSource>(LISTINGS)!;
  const mark = (id: number, value: Record<string, boolean>) =>
    map.setFeatureState({ source: LISTINGS, id }, value);
  const listingAt = (featureId: unknown) => listings[Number(featureId) - 1];
  const isBuilding = (hit: { layer?: { id: string } }) => !!hit.layer?.id.startsWith('predio.');

  /** Prédios e lotes dos imóveis exatos (RF-24). */
  function emphasize() {
    const found = listingHighlights(listings, (index) => active[index]!, selected);
    buildings.update(listings, found.buildings);
    const key = found.lots.map((lot) => `${lot.id}${lot.id === selected ? '*' : ''}`).join();
    if (key === lotsKey) return;
    lotsKey = key;
    void map.getSource<GeoJSONSource>(LOT)!.setData(lotFeatures(found.lots, selected));
  }

  /** Destaca o pin e, se ele estiver dentro de um grupo, o grupo (RF-04). */
  function highlight() {
    for (const id of highlighted) mark(id, { hover: false });
    highlighted = [];
    // O pedido da lista vale mais que um cursor esquecido sobre o mapa.
    const position = positions.get(props().hoveredId ?? pointer ?? '');
    if (position === undefined) return;
    const clusters = map.queryRenderedFeatures({
      layers: [LAYERS.cluster],
      filter: ['in', clusterKey(position), ['get', 'chaves']],
    });
    highlighted = [position, ...clusters.map((cluster) => Number(cluster.id))];
    for (const id of highlighted) mark(id, { hover: true });
  }

  function select(id: string | null) {
    const previous = positions.get(selected ?? '');
    if (previous !== undefined) mark(previous, { selecionado: false });
    marker?.remove();
    marker = null;
    selected = id;
    const position = positions.get(id ?? '');
    const listing = position === undefined ? undefined : listingAt(position);
    void map.getSource<GeoJSONSource>(AREA)!.setData(areaFeatures(listing));
    if (!listing) return;
    mark(position!, { selecionado: true });
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'imobiliary-pino-selecionado';
    element.style.cssText = MARKER_STYLE;
    element.textContent = pinLabel(listing);
    element.addEventListener('click', (event) => {
      event.stopPropagation();
      props().onSelect?.(listing.id);
    });
    const { lon, lat } = listing.localizacao.ponto;
    const exact = listing.localizacao.nivel === 'exata';
    marker = new Marker({ element, ...(exact ? { anchor: 'top', offset: [0, BELOW_PX] } : {}) })
      .setLngLat([lon, lat])
      .addTo(map);
    // O MapLibre troca o rótulo do elemento ao adicionar o marcador.
    element.setAttribute('aria-label', `Imóvel selecionado: ${listing.titulo}`);
  }

  function update() {
    const next = props();
    const key = JSON.stringify(next.filters ?? {});
    const replaced = next.listings !== listings;
    let changed = replaced || key !== filtersKey;
    if (changed) {
      const previous = replaced ? [] : active;
      listings = next.listings;
      filtersKey = key;
      active = listings.map((listing) => matchesFilters(listing, next.filters));
      if (replaced) {
        positions = new globalThis.Map(listings.map((listing, index) => [listing.id, index + 1]));
        map.removeFeatureState({ source: LISTINGS });
        highlighted = [];
      }
      // Os pins mudam na hora pelo estado; os dados novos refazem a contagem dos grupos.
      active.forEach((passes, index) => {
        if (passes !== (previous[index] ?? true)) mark(index + 1, { esmaecido: !passes });
      });
      if (replaced || active.some((passes, index) => passes !== previous[index])) {
        void source().setData(
          listingFeatures(listings, (listing) => active[positions.get(listing.id)! - 1]!),
        );
      }
      if (replaced) {
        select(null);
        // Ids repetidos podem ter mudado de lugar: os lotes são refeitos.
        lotsKey = '?';
      }
    }
    if ((next.selectedId ?? null) !== selected) {
      select(next.selectedId ?? null);
      changed = true;
    }
    if (changed) emphasize();
    highlight();
  }

  function hover(id: string | null) {
    if (id === pointer) return;
    pointer = id;
    highlight();
    props().onHover?.(id);
  }

  // Uma consulta por movimento do cursor, e nenhuma enquanto o mapa se move: os eventos por
  // camada do MapLibre consultariam o mapa uma vez para cada inscrição, no meio do gesto.
  map.on('mousemove', (event: MapMouseEvent) => {
    if (map.isMoving()) return;
    const [hit] = map.queryRenderedFeatures(event.point, {
      layers: [LAYERS.pin, LAYERS.cluster, ...buildings.layers()],
    });
    // Prédio destacado vale pelo imóvel; os outros são paisagem.
    const building = hit && isBuilding(hit) ? buildings.listingAt(hit.id) : undefined;
    const pin = hit && !isBuilding(hit) ? hit : undefined;
    map.getCanvas().style.cursor = pin || building ? 'pointer' : '';
    const pinned = pin && !pin.properties.point_count ? listingAt(pin.id)?.id : undefined;
    hover(building ?? pinned ?? null);
  });
  map.on('mouseout', () => hover(null));
  // Os grupos mudam com o zoom: o destaque acompanha.
  map.on('moveend', () => (highlighted.length ? highlight() : undefined));

  map.on('click', (event: MapMouseEvent) => {
    const [hit] = map.queryRenderedFeatures(event.point, {
      layers: [LAYERS.pin, LAYERS.cluster, LAYERS.count, ...buildings.layers()],
    });
    // O prédio destacado abre a ficha (RF-22); qualquer outro conta como mapa vazio.
    const building =
      !hit || isBuilding(hit)
        ? ((hit && buildings.listingAt(hit.id)) ?? buildings.below(event.point))
        : undefined;
    if (building) {
      props().onSelect?.(building);
      return;
    }
    if (!hit || isBuilding(hit)) {
      if (selected !== null) props().onSelect?.(null);
      return;
    }
    if (!hit.properties.point_count) {
      const listing = listingAt(hit.id);
      if (listing) props().onSelect?.(listing.id);
      return;
    }
    const { coordinates } = hit.geometry as Point;
    void source()
      .getClusterExpansionZoom(Number(hit.properties.cluster_id))
      .then((zoom) => map.easeTo({ center: coordinates as [number, number], zoom: zoom + 0.5 }));
  });

  const refreshBuildings = () => buildings.refresh();
  return { update, refreshBuildings, destroy: () => marker?.remove() };
}
