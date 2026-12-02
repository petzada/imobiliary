// Leitura e escrita do cache de edge da vitrine (E07-09, RNF-03), sobre a Cache API.
import {
  VITRINE_CACHE_TTL_S,
  VITRINE_TAG,
  vitrineOrgTag,
  vitrinePurgeMarker,
} from '@imobiliary/shared/vitrine-cache';

export type EdgeCache = Pick<Cache, 'match' | 'put'>;

export interface Content {
  body: string;
  contentType: string;
}

/**
 * `HIT` e `MISS`: resposta compartilhada; `BYPASS`: pedido com identidade; `DEMO`: stub.
 * O navegador sempre pergunta de novo: o purge não alcança o cache dele.
 */
export type CacheState = 'HIT' | 'MISS' | 'BYPASS' | 'DEMO';

const BROWSER_CACHE: Record<CacheState, string> = {
  HIT: 'public, max-age=0, must-revalidate',
  MISS: 'public, max-age=0, must-revalidate',
  BYPASS: 'private, no-store',
  DEMO: 'no-store',
};

export const STATE_HEADER = 'x-vitrine-cache';
/** Cópias nossas: o `match` da Cloudflare não devolve o `cache-tag`. */
const TAGS_HEADER = 'x-vitrine-tags';
const READ_AT_HEADER = 'x-vitrine-lido-em';

export const visitorResponse = ({ body, contentType }: Content, state: CacheState): Response =>
  new Response(body, {
    headers: {
      'content-type': contentType,
      'cache-control': BROWSER_CACHE[state],
      [STATE_HEADER]: state,
    },
  });

/** Cookies da própria Cloudflare (proteção contra robôs) não identificam ninguém no app. */
const EDGE_COOKIE = /^(__cf|_cf|cf_)/;

/**
 * Pedido com credencial ou cookie (sessão, desbloqueio) não lê nem grava o cache. A vitrine não
 * usa cookie de visitante (D28), então a regra não custa acertos.
 */
export function carriesIdentity(request: Request): boolean {
  if (request.headers.has('authorization')) return true;
  return (request.headers.get('cookie') ?? '')
    .split(';')
    .map((pair) => pair.split('=')[0]!.trim())
    .some((name) => name !== '' && !EDGE_COOKIE.test(name));
}

export async function readCache(cache: EdgeCache, key: string): Promise<Response | null> {
  const hit = await cache.match(key);
  if (!hit) return null;
  const tags = hit.headers.get(TAGS_HEADER)?.split(',');
  const readAt = Number(hit.headers.get(READ_AT_HEADER));
  if (!tags || !readAt) return null;
  const markers = await Promise.all(tags.map((tag) => cache.match(vitrinePurgeMarker(tag))));
  for (const marker of markers) {
    if (marker && Number(await marker.text()) >= readAt) return null;
  }
  const contentType = hit.headers.get('content-type') ?? 'application/json';
  return visitorResponse({ body: await hit.text(), contentType }, 'HIT');
}

/** `readAt`: antes da consulta, para um purge no meio dela também valer. */
export function writeCache(
  cache: EdgeCache,
  key: string,
  { body, contentType }: Content,
  { orgId, readAt }: { orgId: string; readAt: number },
): Promise<void> {
  const tags = `${VITRINE_TAG},${vitrineOrgTag(orgId)}`;
  const headers = {
    'content-type': contentType,
    'cache-control': `public, max-age=${VITRINE_CACHE_TTL_S}`,
    // O purge por tag da zona (deploy) usa este.
    'cache-tag': tags,
    [TAGS_HEADER]: tags,
    [READ_AT_HEADER]: String(readAt),
  };
  return cache.put(key, new Response(body, { headers }));
}
