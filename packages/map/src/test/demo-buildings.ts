// Prédios do Overture sob o ponto dos dois imóveis exatos de demonstração (v0 do ABC). O seed traz
// um `buildingRef` de mentira (`demo-…`), que não existe nos tiles. Só tipos: o laboratório
// também importa daqui.
import type { ListingCard } from '@imobiliary/shared/contracts';

export const DEMO_BUILDINGS: Record<string, string> = {
  a2: '5b9eb814-e0d1-4005-ace5-819f81ac29a7',
  h4: '6fe49f24-43b4-488e-badf-ef9b4aaee844',
};

export const withDemoBuildings = (cards: readonly ListingCard[]): ListingCard[] =>
  cards.map((card) => {
    const buildingRef = DEMO_BUILDINGS[card.id];
    const { localizacao } = card;
    return buildingRef && localizacao.nivel === 'exata'
      ? { ...card, localizacao: { ...localizacao, buildingRef } }
      : card;
  });
