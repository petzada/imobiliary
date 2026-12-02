// Sentry e PostHog nunca são chamados nos testes: o `fetch` é falso.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAnalytics } from './analytics';
import { createErrorTracker } from './errors';

const logged: unknown[] = [];
beforeEach(() => {
  logged.length = 0;
  for (const level of ['log', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation((entry) => void logged.push(entry));
  }
});
afterEach(() => vi.restoreAllMocks());

const fake = (status = 200) =>
  vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}', { status })));
const sent = (send: ReturnType<typeof fake>) => {
  const [url, init] = send.mock.calls[0] ?? [];
  return { url, headers: init?.headers, body: init?.body as string };
};
const failure = () => new TypeError('lead maria@exemplo.com em -23.663912, -46.532087');

describe('rastreador de erros', () => {
  it('sem DSN, só registra no log: tipo, tags e pilha, nunca o texto do erro', async () => {
    const send = fake();
    await createErrorTracker({}, { fetch: send }).captureException(failure(), {
      org_id: 'org-1',
      vazio: undefined,
    });
    expect(send).not.toHaveBeenCalled();
    expect(logged).toEqual([
      {
        outcome: 'erro-capturado',
        tipo: 'TypeError',
        tags: { org_id: 'org-1' },
        pilha: expect.arrayContaining([expect.stringContaining('transport.test.ts')]) as unknown,
      },
    ]);
    expect(JSON.stringify(logged)).not.toMatch(/maria|23\.66|lead/);
  });

  it('com DSN, envia o envelope com a tag org_id e a mensagem sem dado pessoal', async () => {
    const send = fake();
    const env = { SENTRY_DSN: 'https://chave@sentry.exemplo.test/sub/7', SENTRY_ENVIRONMENT: 't' };
    await createErrorTracker(env, { fetch: send }).captureException(failure(), {
      org_id: 'org-1',
    });
    const { url, headers, body } = sent(send);
    expect(url).toBe('https://sentry.exemplo.test/sub/api/7/envelope/');
    expect(headers).toMatchObject({
      'x-sentry-auth': 'Sentry sentry_version=7, sentry_key=chave',
    });
    const [header = '', item = '', payload = ''] = body.split('\n');
    expect(JSON.parse(header)).toMatchObject({ dsn: env.SENTRY_DSN });
    expect(JSON.parse(item)).toEqual({ type: 'event', length: Buffer.byteLength(payload) });
    expect(JSON.parse(payload)).toMatchObject({
      environment: 't',
      tags: { org_id: 'org-1' },
      exception: { values: [{ type: 'TypeError', value: 'lead [email] em [coordenada]' }] },
    });
    expect(payload).not.toContain('maria');
  });

  it.each([
    ['resposta de erro', fake(500), 500],
    [
      'rede fora',
      vi.fn<typeof fetch>(() => Promise.reject(new Error('rede'))),
      'sem-resposta' as const,
    ],
  ])('não lança com %s', async (_, send, status) => {
    const tracker = createErrorTracker({ SENTRY_DSN: 'https://k@s.test/1' }, { fetch: send });
    await expect(tracker.captureException('x')).resolves.toBeUndefined();
    expect(logged).toContainEqual({ outcome: 'sentry-falhou', status });
  });

  it('DSN inválido não envia nem aparece no log', async () => {
    const send = fake();
    await createErrorTracker({ SENTRY_DSN: 'valor-ruim' }, { fetch: send }).captureException('x');
    expect(send).not.toHaveBeenCalled();
    expect(logged).toContainEqual({ outcome: 'sentry-dsn-invalido' });
    expect(JSON.stringify(logged)).not.toContain('valor-ruim');
  });
});

describe('prazo do envio', () => {
  it.each([
    ['sem a variável, 2 s', undefined, 2000],
    ['com a variável, o valor dela', '60000', 60_000],
    ['com valor inválido, 2 s', 'muito', 2000],
    ['com zero, 2 s', '0', 2000],
  ])('%s, no rastreador e na análise de uso', async (_, TELEMETRY_TIMEOUT_MS, expected) => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const env = {
      SENTRY_DSN: 'https://k@s.test/1',
      POSTHOG_KEY: 'phc_teste',
      TELEMETRY_TIMEOUT_MS,
    };
    await createErrorTracker(env, { fetch: fake() }).captureException('x');
    await createAnalytics(env, { fetch: fake() }).capture({ event: 'e', distinctId: 'anon-1' });
    expect(timeout.mock.calls).toEqual([[expected], [expected]]);
  });
});

describe('análise de uso', () => {
  const event = {
    event: '$pageview',
    distinctId: 'anon-550e8400-e29b-41d4-a716-446655440000',
    properties: { org_id: 'org-1', busca: 'maria@exemplo.com' },
  };

  it('sem chave, registra o evento anônimo no log', async () => {
    const send = fake();
    await createAnalytics({}, { fetch: send }).capture(event);
    expect(send).not.toHaveBeenCalled();
    expect(logged).toEqual([
      expect.objectContaining({
        outcome: 'analytics-local',
        event: '$pageview',
        distinct_id: event.distinctId,
        properties: {
          org_id: 'org-1',
          busca: '[email]',
          $process_person_profile: false,
          $geoip_disable: true,
        },
      }),
    ]);
  });

  it('com chave, envia à API de captura; identificado cria perfil', async () => {
    const send = fake();
    const env = { POSTHOG_KEY: 'phc_teste', POSTHOG_HOST: 'https://ph.exemplo.test/' };
    await createAnalytics(env, { fetch: send }).capture({ ...event, identified: true });
    const { url, body } = sent(send);
    expect(url).toBe('https://ph.exemplo.test/i/v0/e/');
    expect(JSON.parse(body)).toMatchObject({
      api_key: 'phc_teste',
      event: '$pageview',
      properties: { org_id: 'org-1', $process_person_profile: true },
    });
  });
});
