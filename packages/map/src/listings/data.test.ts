import type { FeatureCollection, Polygon } from 'geojson';
import { type Filters, toListingCard } from '@imobiliary/shared/contracts';
import { demoListings, httpStubs } from '@imobiliary/shared/stubs';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import type { GeoJSONSourceSpecification } from 'maplibre-gl';
import { describe, expect, it, vi } from 'vitest';

import { areaFeatures, areaRadius, listingFeatures, pinKind, pinLabel } from './data';
import { matchesFilters } from './filters';
import { AREA, listingColors, listingLayers, LISTINGS, LOT } from './style';

const cards = demoListings.map(toListingCard);
const byId = (id: string) => cards.find((card) => card.id === id)!;

describe('filtros do mapa', () => {
  const cases: Filters[] = [
    {},
    { finalidade: 'locacao' },
    { tipos: ['casa', 'sobrado'] },
    { cidade: 'Santo André', bairros: ['Centro'] },
    { precoMin: 3000 },
    { precoMax: 500_000, quartosMin: 2 },
    { vagasMin: 3 },
    { areaMin: 150 },
  ];

  it.each(cases)('passa os mesmos imóveis que a API: %o', (filters) => {
    const api = httpStubs.vitrineListings({ params: undefined, query: filters, body: undefined });
    expect(cards.filter((card) => matchesFilters(card, filters)).map((card) => card.id)).toEqual(
      api.features.map((feature) => feature.properties.id),
    );
  });
});

describe('pins e áreas', () => {
  it('usa o ponto publicado, o desenho pelo tipo e o preço curto', () => {
    const data = listingFeatures(cards, (card) => card.finalidade === 'venda');
    expect(data).toMatchObject({ type: 'FeatureCollection' });
    const [first] = (data as FeatureCollection).features;
    const { lon, lat } = cards[0]!.localizacao.ponto;
    expect(first).toMatchObject({
      id: 1,
      geometry: { coordinates: [lon, lat] },
      properties: { chave: '|1|', ativo: 1, icone: 'pins:apartamento-venda' },
    });
    expect(pinKind(byId('h4'))).toBe('casa');
    expect(pinLabel(byId('a1'))).toMatch(/^R\$\s465\smil$/);
    expect(pinLabel(byId('a3'))).toMatch(/^R\$\s2\.300\/mês$/);
    expect(pinLabel(byId('h3'))).toBe('Vendido');
  });

  it('mostra área de 400 m no aproximado, menor na rua e nenhuma no exato (RF-24)', () => {
    expect(areaRadius(byId('a1'))).toBe(400);
    expect(areaRadius(byId('a3'))).toBe(100);
    expect(areaRadius(byId('a2'))).toBeNull();
    expect((areaFeatures(byId('a2')) as FeatureCollection).features).toEqual([]);
    const [circle] = (areaFeatures(byId('a1')) as FeatureCollection).features;
    const [east] = (circle!.geometry as Polygon).coordinates[0]!;
    const { lon, lat } = byId('a1').localizacao.ponto;
    const meters = (east![0]! - lon) * 111_320 * Math.cos((lat * Math.PI) / 180);
    expect(meters).toBeCloseTo(400, 3);
  });

  it('as camadas são válidas para o MapLibre', () => {
    const element = {} as Element;
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
    const empty: GeoJSONSourceSpecification = {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    };
    const errors = validateStyleMin({
      version: 8,
      sources: {
        [LISTINGS]: {
          ...empty,
          cluster: true,
          clusterProperties: { chaves: ['concat', ['get', 'chave']] },
        },
        [AREA]: empty,
        [LOT]: empty,
      },
      layers: listingLayers(listingColors(element)),
    });
    expect(errors).toEqual([]);
  });
});
