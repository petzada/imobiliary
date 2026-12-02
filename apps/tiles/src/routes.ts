import { ARCHIVE_NAME, COVERAGE_KEY } from './names';

export type Route =
  | { kind: 'coverage' }
  | { kind: 'file'; archive: string }
  | { kind: 'tilejson'; archive: string }
  | { kind: 'tile'; archive: string; z: number; x: number; y: number; ext: string }
  | { kind: 'invalid' };

const TILE = /^\/([^/]+)\/(\d{1,2})\/(\d{1,8})\/(\d{1,8})(\.[a-z]+)?$/;
const SINGLE = /^\/([^/]+)\.(pmtiles|json)$/;
const MAX_ZOOM = 26;

/** `null` = rota inexistente; `invalid` = tile fora da grade. */
export function parseRoute(pathname: string): Route | null {
  if (pathname === `/${COVERAGE_KEY}`) return { kind: 'coverage' };

  const tile = TILE.exec(pathname);
  if (tile) {
    const archive = tile[1]!.replace(/\.pmtiles$/, '');
    if (!ARCHIVE_NAME.test(archive)) return null;
    const [z, x, y] = [Number(tile[2]), Number(tile[3]), Number(tile[4])];
    if (z > MAX_ZOOM || x >= 2 ** z || y >= 2 ** z) return { kind: 'invalid' };
    return { kind: 'tile', archive, z, x, y, ext: tile[5] ?? '' };
  }

  const single = SINGLE.exec(pathname);
  if (!single || !ARCHIVE_NAME.test(single[1]!)) return null;
  return { kind: single[2] === 'json' ? 'tilejson' : 'file', archive: single[1]! };
}
