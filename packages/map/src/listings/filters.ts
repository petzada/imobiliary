// Quais imóveis passam nos filtros (RF-20), para esmaecer os pins. A lista da vitrine usa a mesma
// função, para mapa e lista nunca divergirem. `filters.test.ts` confere contra o stub da API.
import type { Filters, ListingCard } from '@imobiliary/shared/contracts';

const within = (value: number | null, min?: number, max?: number) =>
  (min === undefined && max === undefined) ||
  (value !== null && value >= (min ?? 0) && value <= (max ?? Infinity));

export function matchesFilters(listing: ListingCard, filters: Filters = {}): boolean {
  const { localizacao } = listing;
  return (
    (!filters.finalidade || listing.finalidade === filters.finalidade) &&
    (!filters.tipos?.length || filters.tipos.includes(listing.tipo)) &&
    (!filters.cidade || localizacao.cidade === filters.cidade) &&
    (!filters.bairros?.length || filters.bairros.includes(localizacao.bairro)) &&
    within(listing.preco, filters.precoMin, filters.precoMax) &&
    within(listing.quartos, filters.quartosMin) &&
    within(listing.vagas, filters.vagasMin) &&
    within(listing.areaUtil ?? listing.areaTotal, filters.areaMin)
  );
}
