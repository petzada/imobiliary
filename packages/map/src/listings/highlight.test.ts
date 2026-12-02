import type { ListingCard } from '@imobiliary/shared/contracts';
import { describe, expect, it } from 'vitest';

import { buildingFeatureId } from '../buildings';
import { DEMO_BUILDINGS, withDemoBuildings } from '../test/demo-buildings';
import { demoCards } from '../test/fixtures';
import { associatedBuilding, listingHighlights } from './highlight';

const cards = withDemoBuildings(demoCards());
const all = () => true;
const byId = (id: string) => cards.find((card) => card.id === id)!;
const building = (id: string) => buildingFeatureId(DEMO_BUILDINGS[id]!)!;

describe('destaque do imóvel exato (RF-24)', () => {
  it('nos 8 imóveis do seed, só os 2 exatos ganham prédio, com pavimentos × 3,1 m', () => {
    expect(cards).toHaveLength(8);
    const { buildings, lots } = listingHighlights(cards, all, null);
    expect(lots).toEqual([]);
    expect([...buildings.keys()].sort()).toEqual([building('a2'), building('h4')].sort());
    expect(buildings.get(building('a2'))).toMatchObject({ listingId: 'a2', selecionado: false });
    expect(buildings.get(building('a2'))!.alturaM).toBeCloseTo(37.2);
    expect(buildings.get(building('h4'))!.alturaM).toBeCloseTo(6.2);
  });

  it.each(cards.filter((card) => card.localizacao.nivel !== 'exata').map((card) => card.id))(
    '%s não é exato: nada é destacado, nem selecionado e nem com prédio no objeto (RNF-20)',
    (id) => {
      const card = byId(id);
      // Um objeto fora do contrato, com o prédio vazado: o mapa ignora.
      const leaked = {
        ...card,
        localizacao: { ...card.localizacao, buildingRef: DEMO_BUILDINGS.a2 },
      } as ListingCard;
      expect(associatedBuilding(leaked)).toBeNull();
      const { buildings, lots } = listingHighlights([leaked], all, id);
      expect(buildings.size).toBe(0);
      expect(lots).toEqual([]);
    },
  );

  it('exato sem prédio associado vira lote; o seed traz refs que não são do Overture', () => {
    const { buildings, lots } = listingHighlights(demoCards(), all, null);
    expect(buildings.size).toBe(0);
    expect(lots.map((lot) => lot.id).sort()).toEqual(['a2', 'h4']);
    const bare = {
      ...byId('a2'),
      localizacao: { ...byId('a2').localizacao, buildingRef: null },
    } as ListingCard;
    expect(listingHighlights([bare], all, null).lots).toHaveLength(1);
  });

  it('fora do filtro não destaca, a não ser o selecionado', () => {
    const none = () => false;
    expect(listingHighlights(cards, none, null).buildings.size).toBe(0);
    expect([...listingHighlights(cards, none, 'h4').buildings.values()]).toMatchObject([
      { listingId: 'h4', selecionado: true },
    ]);
  });

  it('no mesmo prédio vale a maior altura e o clique é do selecionado', () => {
    const other = { ...byId('a2'), id: 'b2', pavimentos: null };
    const pair = [byId('a2'), other];
    const read = (selected: string | null) =>
      listingHighlights(pair, all, selected).buildings.get(building('a2'))!;
    expect(read(null)).toMatchObject({ listingId: 'a2', selecionado: false });
    expect(read('b2')).toMatchObject({ listingId: 'b2', selecionado: true });
    expect(read('b2').alturaM).toBeCloseTo(37.2);
    expect(listingHighlights([other], all, null).buildings.get(building('a2'))!.alturaM).toBeNull();
  });
});
