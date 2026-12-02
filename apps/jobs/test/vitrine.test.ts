import { VITRINE_TAG, vitrinePurgeMarker } from '@imobiliary/shared/vitrine-cache';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobContext } from '../src/events';
import { onCoveragePublished, onListingChanged, onListingPublished } from '../src/vitrine';
import { cacheApiPurger, purgerFor, zonePurger } from '../src/vitrine/purge';
import { sample } from './samples';

const ok = () => Promise.resolve(Response.json({ success: true }));
const context = (env: object = {}) => ({ env, messageId: 'm', attempts: 1 }) as JobContext;
const deploy = { CF_PURGE_ZONE_ID: 'zona', CF_PURGE_TOKEN: 'token-de-teste' };

const put = vi.fn((key: string, response: Response) => Promise.resolve(void [key, response]));
beforeEach(() => {
  put.mockClear();
  vi.stubGlobal('caches', { default: { put } });
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('purge por marca na zona (deploy)', () => {
  it('pede à API da zona as marcas, com o token', async () => {
    const send = vi.fn((_url: string, _init: RequestInit) => ok());
    await zonePurger({ zoneId: 'zona', token: 'token-de-teste', fetch: send }).purge(['org-a']);
    const [url, init] = send.mock.calls[0]!;
    expect(url).toBe('https://api.cloudflare.com/client/v4/zones/zona/purge_cache');
    expect(init).toMatchObject({
      method: 'POST',
      headers: { authorization: 'Bearer token-de-teste' },
      body: '{"tags":["org-a"]}',
    });
  });

  it.each([
    [429, { success: false }],
    [200, { success: false }],
    [500, 'fora do ar'],
  ])('status %s sem sucesso lança erro, sem o token', async (status, body) => {
    const send = () => Promise.resolve(new Response(JSON.stringify(body), { status }));
    const purger = zonePurger({ zoneId: 'zona', token: 'token-de-teste', fetch: send });
    const error = await purger.purge(['org-a']).catch((e: Error) => e.message);
    expect(error).toBe(`Purge do cache recusado (status ${status})`);
  });

  it('com os segredos, os consumidores usam a zona; com um só, falham', async () => {
    const send = vi.fn((_url: string, _init: RequestInit) => ok());
    vi.stubGlobal('fetch', send);
    await onListingChanged(sample('listing.changed'), context(deploy));
    expect(send.mock.calls[0]?.[1].body).toBe('{"tags":["org-org-1"]}');
    expect(put).not.toHaveBeenCalled();
    expect(() => purgerFor({ CF_PURGE_TOKEN: 'x' } as unknown as Env)).toThrow('andam juntos');
  });
});

describe('purge local, pela Cache API', () => {
  it('grava o instante no marcador de cada marca', async () => {
    await cacheApiPurger({ put } as unknown as Cache, () => 1234).purge(['org-a', 'org-b']);
    expect(put.mock.calls.map(([key]) => key)).toEqual(['org-a', 'org-b'].map(vitrinePurgeMarker));
    expect(await put.mock.calls[0]![1].text()).toBe('1234');
    expect(put.mock.calls[0]![1].headers.get('cache-control')).toBe('public, max-age=120');
  });
});

describe('consumidores', () => {
  const purged = () => put.mock.calls.map(([key]) => key);

  it('imóvel alterado ou publicado invalida a vitrine da organização', async () => {
    await onListingChanged(sample('listing.changed'), context());
    await onListingPublished(sample('listing.published'), context());
    expect(purged()).toEqual([vitrinePurgeMarker('org-org-1'), vitrinePurgeMarker('org-org-1')]);
  });

  it('3D publicado invalida todas as vitrines; erro de geração, nenhuma', async () => {
    const message = sample('coverage.published');
    const codigoIbge = '3547809';
    await onCoveragePublished(
      { ...message, dados: { codigoIbge, status: 'erro', erro: 'falhou' } },
      context(),
    );
    expect(purged()).toEqual([]);
    await onCoveragePublished(
      { ...message, dados: { codigoIbge, status: 'publicado', versao: 'v1' } },
      context(),
    );
    expect(purged()).toEqual([vitrinePurgeMarker(VITRINE_TAG)]);
  });

  it('falha no purge pede a reentrega', async () => {
    put.mockRejectedValueOnce(new Error('cache fora'));
    await expect(onListingChanged(sample('listing.changed'), context())).rejects.toThrow();
  });
});
