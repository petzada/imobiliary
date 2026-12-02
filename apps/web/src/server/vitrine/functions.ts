// Dados da vitrine no servidor (E07). Stubs de demonstração: troque o corpo do `handler` pela
// implementação real. Saídas só com tipos públicos (RNF-20).
import type { FiltersInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { publicStub, vitrineHeaderStub } from '../stubs/fn';

export const vitrineHeader = createServerFn({ method: 'GET' }).handler(() => vitrineHeaderStub());

export const vitrineListings = createServerFn({ method: 'GET' })
  .validator((data: { filtros: FiltersInput }) => data)
  .handler(({ data }) => publicStub('vitrineListings', { query: data.filtros }));

export const vitrineListing = createServerFn({ method: 'GET' })
  .validator((data: { id: string }) => data)
  .handler(({ data }) => publicStub('listing', { params: data }));

export const vitrineNearby = createServerFn({ method: 'GET' })
  .validator((data: { id: string }) => data)
  .handler(({ data }) => publicStub('listingNearby', { params: data }));
