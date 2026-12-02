// Dados da vitrine no servidor (E07). Carteira e ficha leem o banco, com o mesmo cache de edge
// dos HTTP públicos; cabeçalho e entorno ainda são de demonstração. Saídas só com tipos públicos
// (RNF-20).
import {
  type FiltersInput,
  type HttpResponse,
  Id,
  parseFilters,
  parseInput,
} from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { publicStub, vitrineHeaderStub } from '../stubs/fn';
import { respondJson } from './respond';

export const vitrineHeader = createServerFn({ method: 'GET' }).handler(() => vitrineHeaderStub());

export const vitrineListings = createServerFn({ method: 'GET' })
  .validator((data: { filtros: FiltersInput }) => data)
  .handler(({ data, context }) =>
    respondJson<HttpResponse<'vitrineListings'>>(
      { tipo: 'carteira', filtros: parseFilters(data.filtros) },
      context,
    ),
  );

export const vitrineListing = createServerFn({ method: 'GET' })
  .validator((data: { id: string }) => data)
  .handler(({ data, context }) =>
    respondJson<HttpResponse<'listing'>>({ tipo: 'imovel', id: parseInput(Id, data.id) }, context),
  );

export const vitrineNearby = createServerFn({ method: 'GET' })
  .validator((data: { id: string }) => data)
  .handler(({ data }) => publicStub('listingNearby', { params: data }));
