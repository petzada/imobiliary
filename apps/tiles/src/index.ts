// Worker de PMTiles (E01-05): tiles, TileJSON, coverage.json e o arquivo cru do R2,
// com cache no edge. Dados públicos: CORS `*`, sem credenciais e sem banco (RNF-02).
import { EMPTY_TILE, failure, JSON_TYPE, MVT_TYPE, readContent, type Env } from './content';
import { parseRange, rangeKey } from './range';
import { parseRoute } from './routes';

const METHODS = 'GET, HEAD, OPTIONS';
/** Trecho maior que isto é servido direto do R2, sem ocupar o cache. */
const MAX_CACHED_RANGE = 8 * 1024 * 1024;

function withCors(headers: Headers): Headers {
  headers.set('access-control-allow-origin', '*');
  headers.set('access-control-expose-headers', 'accept-ranges, content-range, etag, x-cache');
  return headers;
}

function preflight(): Response {
  const headers = withCors(new Headers());
  headers.set('access-control-allow-methods', METHODS);
  headers.set('access-control-allow-headers', '*');
  headers.set('access-control-max-age', '86400');
  return new Response(null, { status: 204, headers });
}

/** Aplica ao conteúdo (novo ou do cache) o que depende de quem pediu. */
function deliver(request: Request, content: Response, cache?: 'HIT' | 'MISS'): Response {
  const headers = withCors(new Headers(content.headers));
  if (cache) headers.set('x-cache', cache);
  if (headers.has(EMPTY_TILE)) {
    for (const name of [EMPTY_TILE, 'content-length', 'content-type']) headers.delete(name);
    return new Response(null, { status: 204, headers });
  }
  const status = content.status === 200 && headers.has('content-range') ? 206 : content.status;

  const etag = headers.get('etag');
  const known = request.headers.get('if-none-match');
  if (
    status === 200 &&
    etag &&
    known?.split(',').some((v) => v.trim().replace(/^W\//, '') === etag)
  ) {
    headers.delete('content-length');
    return new Response(null, { status: 304, headers });
  }

  // Vetor e JSON saem comprimidos: o runtime codifica o corpo conforme o content-encoding.
  const type = headers.get('content-type');
  if (status === 200 && (type === MVT_TYPE || type === JSON_TYPE)) {
    headers.set('vary', 'accept-encoding');
    if (/\bgzip\b/.test(request.headers.get('accept-encoding') ?? '')) {
      headers.set('content-encoding', 'gzip');
      headers.delete('content-length');
    }
  }
  return new Response(request.method === 'HEAD' ? null : content.body, { status, headers });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method === 'OPTIONS') return preflight();
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return deliver(request, failure(405, 'Método não permitido', { allow: METHODS }));
    }

    const url = new URL(request.url);
    const route = parseRoute(url.pathname);
    if (!route) return deliver(request, failure(404, 'Rota não encontrada'));
    if (route.kind === 'invalid') return deliver(request, failure(400, 'Tile fora da grade'));

    try {
      const range = route.kind === 'file' ? parseRange(request.headers.get('range')) : null;
      // A query do cliente fica fora da chave: não serve para furar o cache.
      const key = new URL(url.pathname, url.origin);
      if (range) key.searchParams.set('range', rangeKey(range));
      const cacheKey = new Request(key);

      const cached = await caches.default.match(cacheKey);
      if (cached) return deliver(request, cached, 'HIT');

      const content = await readContent(route, range, url.origin, env);
      // O arquivo inteiro nunca entra no cache (pode ter centenas de MB).
      const fits =
        route.kind !== 'file' ||
        (range !== null && Number(content.headers.get('content-length')) <= MAX_CACHED_RANGE);
      if (request.method === 'GET' && fits && content.status === 200) {
        ctx.waitUntil(caches.default.put(cacheKey, content.clone()));
      }
      return deliver(request, content, 'MISS');
    } catch (error) {
      console.error('tiles: falha ao responder', url.pathname, error);
      return deliver(request, failure(500, 'Erro ao ler o mapa'));
    }
  },
};
