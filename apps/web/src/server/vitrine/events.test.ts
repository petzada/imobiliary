import { UsageEvent, type UsageEventType } from '@imobiliary/shared/contracts';
import { describe, expect, it, vi } from 'vitest';
import { createUsageLimiter, handleUsageEvent, type UsageDeps } from './events';

const HOST = 'alfa.imobiliary.com.br';
const org = { orgId: 'org-alfa', slug: 'alfa', statusConta: 'teste' as const, creciValidado: true };

const deps = (over: Partial<UsageDeps> = {}) => {
  const record = vi.fn<UsageDeps['record']>(() => Promise.resolve(true));
  const capture = vi.fn<UsageDeps['analytics']['capture']>(() => Promise.resolve());
  return {
    record,
    capture,
    context: { host: HOST, org, cacheKey: '' },
    analytics: { capture },
    defer: vi.fn(),
    allow: () => true,
    ...over,
  };
};

const event = (tipo: UsageEventType, extra: Record<string, unknown> = {}) => ({
  tipo,
  host: HOST,
  ...extra,
});
const request = (body: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://${HOST}/api/v1/events`, {
    method: 'POST',
    headers: { 'sec-fetch-site': 'same-origin', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('evento aceito', () => {
  it('responde 204 sem cookie, conta e repassa à análise sem identificar o visitante', async () => {
    const d = deps();
    const incoming = () =>
      request(event('listing_open', { listingId: 'a3' }), {
        cookie: 'sessao=ficticia',
        'cf-connecting-ip': '203.0.113.7',
        'user-agent': 'Navegador de teste',
      });
    const response = await handleUsageEvent(incoming(), d);
    await handleUsageEvent(incoming(), d);
    expect(response.status).toBe(204);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(d.record).toHaveBeenCalledWith(org, event('listing_open', { listingId: 'a3' }));
    const [first, second] = d.capture.mock.calls.map(([sent]) => sent);
    expect(first).toEqual({
      event: 'listing_open',
      distinctId: expect.stringMatching(/^anon-[0-9a-f-]{36}$/) as unknown,
      properties: {
        org_id: 'org-alfa',
        org_slug: 'alfa',
        area: 'vitrine',
        listing_id: 'a3',
        $host: HOST,
      },
    });
    expect(second!.distinctId).not.toBe(first!.distinctId);
    expect(JSON.stringify(d.capture.mock.calls)).not.toMatch(/203\.0\.113|ficticia|Navegador/);
  });

  it('a visita é da vitrine: o imóvel enviado junto não conta', async () => {
    const d = deps();
    await handleUsageEvent(request(event('vitrine_view', { listingId: 'a3' })), d);
    expect(d.record).toHaveBeenCalledWith(org, { ...event('vitrine_view'), listingId: undefined });
  });

  it('aceita o Origin do próprio host quando não há sec-fetch-site, com porta', async () => {
    const incoming = new Request(`https://${HOST}/api/v1/events`, {
      method: 'POST',
      headers: { origin: `https://${HOST}:8443` },
      body: JSON.stringify(event('share', { host: `${HOST}:8443` })),
    });
    expect((await handleUsageEvent(incoming, deps())).status).toBe(204);
  });

  it('o que o banco não conta não vai à análise', async () => {
    const d = deps({ record: () => Promise.resolve(false) });
    expect((await handleUsageEvent(request(event('contact_click')), d)).status).toBe(204);
    expect(d.defer).not.toHaveBeenCalled();
  });
});

describe('endereço público', () => {
  const foreign = (headers: Record<string, string>) =>
    new Request(`https://${HOST}/api/v1/events`, {
      method: 'POST',
      headers,
      body: JSON.stringify(event('share')),
    });

  it.each([
    ['de outro site', 403, request(event('share'), { 'sec-fetch-site': 'cross-site' })],
    ['de subdomínio vizinho', 403, request(event('share'), { 'sec-fetch-site': 'same-site' })],
    ['sem origem', 403, foreign({})],
    ['com Origin de outro host', 403, foreign({ origin: 'https://beta.imobiliary.com.br' })],
    ['que não é JSON', 400, request('oi')],
    ['grande demais', 400, request(JSON.stringify(event('share')) + ' '.repeat(2000))],
    ['de tipo desconhecido', 400, request({ tipo: 'outro', host: HOST })],
    ['de ficha sem imóvel', 400, request(event('listing_open'))],
    ['com identificador do visitante', 400, request(event('share', { visitorId: 'abc' }))],
    ['com host de outra vitrine', 400, request(event('share', { host: 'beta.localhost' }))],
  ])('recusa pedido %s', async (_, status, incoming) => {
    const d = deps();
    await expect(handleUsageEvent(incoming, d)).rejects.toMatchObject({ status });
    expect(d.record).not.toHaveBeenCalled();
    expect(d.defer).not.toHaveBeenCalled();
  });

  it('o domínio raiz não tem vitrine', async () => {
    const d = deps({ context: { host: 'imobiliary.com.br', org: null, cacheKey: '' } });
    await expect(handleUsageEvent(request(event('share')), d)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('acima do teto responde 429 sem tocar no banco', async () => {
    const d = deps({ allow: createUsageLimiter({ isolate: 10, org: 1 }) });
    await handleUsageEvent(request(event('share')), d);
    await expect(handleUsageEvent(request(event('share')), d)).rejects.toMatchObject({
      status: 429,
    });
    expect(d.record).toHaveBeenCalledTimes(1);
  });
});

describe('teto por janela', () => {
  it('vale por organização e no total do isolate, e zera na janela seguinte', () => {
    let time = 100_000;
    const allow = createUsageLimiter({ isolate: 3, org: 2 }, 1000, () => time);
    expect(['a', 'a', 'a'].map(allow)).toEqual([true, true, false]);
    // O excesso de `a` não gastou a cota das outras.
    expect(['b', 'c'].map(allow)).toEqual([true, false]);
    time += 1000;
    expect(allow('a')).toBe(true);
  });

  it('o corpo máximo cobre o maior evento do contrato', () => {
    const largest = event('listing_open', { listingId: 'x'.repeat(64), host: 'h'.repeat(253) });
    expect(UsageEvent.safeParse(largest).success).toBe(true);
    expect(JSON.stringify(largest).length).toBeLessThan(1024);
  });
});
