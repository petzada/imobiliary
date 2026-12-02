import { VITRINE_TAG, vitrineOrgTag, vitrinePurgeMarker } from '@imobiliary/shared/vitrine-cache';
import { describe, expect, it } from 'vitest';
import { carriesIdentity, type EdgeCache, readCache, writeCache } from './edge-cache';
import { resourceFromUrl, resourceKey } from './resources';

/** Cache em memória, sem prazo. Como a Cloudflare, o `match` não devolve o `cache-tag`. */
function memoryCache() {
  const entries = new Map<string, Response>();
  const cache = {
    match: (key: string) => {
      const found = entries.get(key)?.clone();
      found?.headers.delete('cache-tag');
      return Promise.resolve(found);
    },
    put: (key: string, response: Response) => Promise.resolve(void entries.set(key, response)),
  } as unknown as EdgeCache;
  return { cache, entries };
}

const key = (url: string, host = 'alfa.imobiliary.com.br') =>
  resourceKey(host, resourceFromUrl(new URL(url, `https://${host}`))!);
const json = (body: string) => ({ body, contentType: 'application/json' });
const purge = (cache: EdgeCache, tag: string, at: number) =>
  cache.put(vitrinePurgeMarker(tag), new Response(String(at)));

describe('chave do cache', () => {
  it('inclui o host: o mesmo caminho em duas vitrines são duas entradas', () => {
    for (const path of ['/api/v1/vitrine/listings.geojson', '/api/v1/listings/abc']) {
      const alfa = key(path, 'alfa.imobiliary.com.br');
      expect(alfa).toBe(`https://alfa.imobiliary.com.br${path}`);
      expect(key(path, 'beta.imobiliary.com.br')).not.toBe(alfa);
      expect(key(path, 'alfaimoveis.com.br')).not.toBe(alfa);
    }
  });

  it('só leva os filtros do contrato, em ordem fixa', () => {
    const base = key('/api/v1/vitrine/listings.geojson?finalidade=venda&tipo=casa&quartos=2');
    expect(
      key(
        '/api/v1/vitrine/listings.geojson?quartos=2&utm_source=x&_=123&tipo=casa&finalidade=venda',
      ),
    ).toBe(base);
    expect(key('/api/v1/vitrine/listings.geojson?finalidade=locacao')).not.toBe(base);
    expect(key('/api/v1/listings/abc/?x=1')).toBe(key('/api/v1/listings/abc'));
  });

  it.each([
    '/api/v1/listings/abc/nearby',
    '/api/v1/listings/available/token',
    '/api/v1/unlock/abc',
    '/api/v1/listings/a%20b',
    '/vitrine',
  ])('%s não é cacheado', (path) => {
    expect(resourceFromUrl(new URL(path, 'https://alfa.imobiliary.com.br'))).toBeNull();
  });
});

describe('pedido com identidade', () => {
  const request = (headers: Record<string, string>) =>
    new Request('https://alfa.imobiliary.com.br/', { headers });

  it.each<Record<string, string>>([
    // Nomes do Better Auth no app (`cookiePrefix: 'imobiliary'`).
    { cookie: 'imobiliary.session_token=x' },
    { cookie: '__Secure-imobiliary.session_token=x' },
    { cookie: 'imobiliary.two_factor=x' },
    { cookie: '__cf_bm=1; desbloqueio=x' },
    { authorization: 'Bearer x' },
  ])('%o não usa o cache compartilhado', (headers) => {
    expect(carriesIdentity(request(headers))).toBe(true);
  });

  it('visitante sem cookie, ou só com os da Cloudflare, usa', () => {
    expect(carriesIdentity(request({}))).toBe(false);
    expect(carriesIdentity(request({ cookie: '__cf_bm=1; cf_clearance=2; _cfuvid=3' }))).toBe(
      false,
    );
  });
});

describe('leitura e invalidação', () => {
  const path = '/api/v1/vitrine/listings.geojson';

  it('devolve o gravado, sem os cabeçalhos internos e sem cache no navegador', async () => {
    const { cache, entries } = memoryCache();
    await writeCache(cache, key(path), json('{"a":1}'), { orgId: 'org-alfa', readAt: 1000 });
    const stored = entries.get(key(path))!;
    expect(stored.headers.get('cache-tag')).toBe('vitrine,org-org-alfa');
    expect(stored.headers.get('cache-control')).toBe('public, max-age=60');

    const hit = (await readCache(cache, key(path)))!;
    expect(await hit.text()).toBe('{"a":1}');
    expect(Object.fromEntries(hit.headers)).toEqual({
      'content-type': 'application/json',
      'cache-control': 'public, max-age=0, must-revalidate',
      'x-vitrine-cache': 'HIT',
    });
  });

  it('uma vitrine nunca recebe a entrada de outra', async () => {
    const { cache } = memoryCache();
    await writeCache(cache, key(path), json('alfa'), { orgId: 'alfa', readAt: 1000 });
    expect(await readCache(cache, key(path, 'beta.imobiliary.com.br'))).toBeNull();
  });

  it('o purge da organização invalida só o que ela leu antes dele', async () => {
    const { cache } = memoryCache();
    const beta = key(path, 'beta.imobiliary.com.br');
    await writeCache(cache, key(path), json('1'), { orgId: 'alfa', readAt: 1000 });
    await writeCache(cache, beta, json('2'), { orgId: 'beta', readAt: 1000 });
    await purge(cache, vitrineOrgTag('alfa'), 2000);
    expect(await readCache(cache, key(path))).toBeNull();
    expect(await readCache(cache, beta)).not.toBeNull();

    // Consulta que começou antes do purge e gravou depois também não vale.
    await writeCache(cache, key(path), json('3'), { orgId: 'alfa', readAt: 2000 });
    expect(await readCache(cache, key(path))).toBeNull();
    await writeCache(cache, key(path), json('4'), { orgId: 'alfa', readAt: 2001 });
    expect(await readCache(cache, key(path))).not.toBeNull();

    await purge(cache, VITRINE_TAG, 3000);
    expect(await readCache(cache, key(path))).toBeNull();
    expect(await readCache(cache, beta)).toBeNull();
  });
});
