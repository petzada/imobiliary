// O que sai de cada rota, lido do R2. As respostas daqui vão para o cache do edge sem
// compressão e sem CORS; isso é aplicado na saída (index.ts).
import { EtagMismatch, PMTiles, ResolvedValueCache, TileType, tileTypeExt } from 'pmtiles';
import type { Source } from 'pmtiles';
import { COVERAGE_KEY, isVersioned } from './names';
import { resolveRange, type RangeSpec } from './range';
import type { Route } from './routes';

export interface Env {
  TILES: R2Bucket;
}

export const JSON_TYPE = 'application/json; charset=utf-8';
export const MVT_TYPE = 'application/x-protobuf';
/** Marca interna de tile sem dado: um 204 guardado não volta da Cache API local. */
export const EMPTY_TILE = 'x-empty-tile';

const TILE_TYPES: Partial<Record<TileType, string>> = {
  [TileType.Mvt]: MVT_TYPE,
  [TileType.Png]: 'image/png',
  [TileType.Jpeg]: 'image/jpeg',
  [TileType.Webp]: 'image/webp',
  [TileType.Avif]: 'image/avif',
};

const IMMUTABLE = 'public, max-age=31536000, immutable';
const UNVERSIONED = 'public, max-age=300';
const MANIFEST = 'public, max-age=60';
const cacheControl = (archive: string) => (isVersioned(archive) ? IMMUTABLE : UNVERSIONED);

export function failure(status: number, message: string, headers: HeadersInit = {}): Response {
  const all = new Headers(headers);
  all.set('content-type', 'text/plain; charset=utf-8');
  all.set('cache-control', 'no-store');
  return new Response(message, { status, headers: all });
}

const notFound = () => failure(404, 'Arquivo não encontrado');

class ArchiveNotFound extends Error {}

class R2Source implements Source {
  constructor(
    private readonly bucket: R2Bucket,
    private readonly key: string,
  ) {}

  getKey() {
    return this.key;
  }

  async getBytes(offset: number, length: number, _signal?: AbortSignal, etag?: string) {
    const object = await this.bucket.get(this.key, {
      range: { offset, length },
      ...(etag ? { onlyIf: { etagMatches: etag } } : {}),
    });
    if (!object) throw new ArchiveNotFound(this.key);
    // O arquivo mudou desde a leitura do cabeçalho: o pmtiles descarta o cache e tenta de novo.
    if (!('body' in object)) throw new EtagMismatch();
    return { data: await object.arrayBuffer(), etag: object.etag };
  }
}

// Cabeçalhos e diretórios ficam na memória do isolate; promessas não cruzam requisições.
const DIRECTORIES = new ResolvedValueCache(64);

async function archiveContent(
  route: Extract<Route, { kind: 'tile' | 'tilejson' }>,
  origin: string,
  env: Env,
): Promise<Response> {
  const archive = new PMTiles(new R2Source(env.TILES, `${route.archive}.pmtiles`), DIRECTORIES);
  try {
    const header = await archive.getHeader();
    const headers = new Headers({ 'cache-control': cacheControl(route.archive) });

    if (route.kind === 'tilejson') {
      const tilejson = await archive.getTileJson(`${origin}/${route.archive}`);
      headers.set('content-type', JSON_TYPE);
      headers.set('etag', `"${header.etag}"`);
      return new Response(JSON.stringify(tilejson), { headers });
    }

    if (route.ext && route.ext !== tileTypeExt(header.tileType)) {
      return failure(400, 'Extensão diferente do tipo do arquivo');
    }
    const tile = await archive.getZxy(route.z, route.x, route.y);
    // Sem dado nesse ponto (mar, fora do recorte ou do zoom): resposta vazia e cacheável.
    if (!tile) {
      headers.set(EMPTY_TILE, '1');
      return new Response('', { headers });
    }
    headers.set('content-type', TILE_TYPES[header.tileType] ?? 'application/octet-stream');
    headers.set('content-length', String(tile.data.byteLength));
    headers.set('etag', `"${(await archive.getHeader()).etag}"`);
    return new Response(tile.data, { headers });
  } catch (error) {
    if (error instanceof ArchiveNotFound) return notFound();
    throw error;
  }
}

/** O .pmtiles cru, para o protocolo `pmtiles://` do cliente (HTTP range). */
async function fileContent(archive: string, spec: RangeSpec | null, env: Env) {
  const key = `${archive}.pmtiles`;
  const head = await env.TILES.head(key);
  if (!head) return notFound();

  const range = spec && resolveRange(spec, head.size);
  if (spec && !range) {
    return failure(416, 'Intervalo inválido', { 'content-range': `bytes */${head.size}` });
  }
  const object = await env.TILES.get(key, {
    onlyIf: { etagMatches: head.etag },
    ...(range ? { range } : {}),
  });
  if (!object || !('body' in object)) return failure(503, 'Arquivo em troca, tente de novo');

  const headers = new Headers({
    'content-type': 'application/vnd.pmtiles',
    'cache-control': cacheControl(archive),
    'accept-ranges': 'bytes',
    'content-length': String(range ? range.length : head.size),
    etag: head.httpEtag,
  });
  // A Cache API não aceita 206: o trecho é guardado como 200 e volta a ser 206 na saída.
  if (range) {
    const last = range.offset + range.length - 1;
    headers.set('content-range', `bytes ${range.offset}-${last}/${head.size}`);
  }
  return new Response(object.body, { headers });
}

async function coverageContent(env: Env) {
  const object = await env.TILES.get(COVERAGE_KEY);
  if (!object) return notFound();
  return new Response(object.body, {
    headers: {
      'content-type': JSON_TYPE,
      'cache-control': MANIFEST,
      'content-length': String(object.size),
      etag: object.httpEtag,
    },
  });
}

export function readContent(
  route: Exclude<Route, { kind: 'invalid' }>,
  range: RangeSpec | null,
  origin: string,
  env: Env,
): Promise<Response> {
  if (route.kind === 'coverage') return coverageContent(env);
  if (route.kind === 'file') return fileContent(route.archive, range, env);
  return archiveContent(route, origin, env);
}
