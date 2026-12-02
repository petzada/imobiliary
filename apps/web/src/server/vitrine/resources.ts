// O que a vitrine cacheia no edge e com qual chave. Puro, sem runtime.
import {
  type Filters,
  HTTP_ENDPOINTS,
  httpPath,
  Id,
  parseFilters,
  serializeFilters,
} from '@imobiliary/shared/contracts';
import { cacheKey } from '../tenant/resolve';

export type Resource =
  { tipo: 'cabecalho' } | { tipo: 'carteira'; filtros: Filters } | { tipo: 'imovel'; id: string };

const PORTFOLIO = httpPath('vitrineListings');
/** Só chave de cache: o cabeçalho sai no HTML, não existe rota HTTP neste caminho. */
const HEADER = '/api/v1/vitrine/cabecalho';
const LISTING = /^\/api\/v1\/listings\/([^/]+)\/?$/;

export const contentTypeOf = ({ tipo }: Resource): string =>
  HTTP_ENDPOINTS[tipo === 'carteira' ? 'vitrineListings' : 'listing'].contentType;

export function resourceFromUrl(url: URL): Resource | null {
  if (url.pathname === PORTFOLIO) return { tipo: 'carteira', filtros: parseFilters(url.search) };
  const id = LISTING.exec(url.pathname)?.[1];
  return id && Id.safeParse(id).success ? { tipo: 'imovel', id } : null;
}

/**
 * A chave do E01-06 (host + caminho + busca) sobre a URL canônica: só os filtros do contrato, em
 * ordem fixa. Parâmetro estranho (UTM, número aleatório) não fura o cache.
 */
export function resourceKey(host: string, resource: Resource): string {
  const url = new URL(`https://${host}`);
  if (resource.tipo === 'cabecalho') {
    url.pathname = HEADER;
  } else if (resource.tipo === 'carteira') {
    url.pathname = PORTFOLIO;
    url.search = serializeFilters(resource.filtros);
  } else {
    url.pathname = httpPath('listing').replace('{id}', resource.id);
  }
  return cacheKey(url, host);
}
