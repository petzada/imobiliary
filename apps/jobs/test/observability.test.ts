// Erro de consumidor e de cron no rastreador, com `org_id`. O Sentry é um `fetch` falso.
import { queueMessage } from '@imobiliary/shared/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index';
import { orgIdOf } from '../src/observability';
import { consume, subscribers, type Subscribers } from '../src/router';
import { sample } from './samples';

const logged: unknown[] = [];
const send = vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}')));
beforeEach(() => {
  logged.length = 0;
  send.mockClear();
  vi.stubGlobal('fetch', send);
  for (const level of ['log', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation((entry) => void logged.push(entry));
  }
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const failing: Subscribers = {
  ...subscribers,
  'listing.published': [() => Promise.reject(new RangeError('lead (11) 98765-4321'))],
};

const run = (env: object) => {
  const message = {
    id: '1',
    body: sample('listing.published'),
    attempts: 2,
    ack: vi.fn(),
    retry: vi.fn(),
  };
  const batch = { queue: 'imobiliary-prod-listing-published', messages: [message] };
  return consume(batch as unknown as MessageBatch, env as Env, failing).then(() => message);
};

describe('erros das filas', () => {
  it('com SENTRY_DSN, o erro forçado chega com org_id e sem dado pessoal', async () => {
    const message = await run({ SENTRY_DSN: 'https://chave@sentry.exemplo.test/1' });
    expect(message.retry).toHaveBeenCalledOnce();
    const body = send.mock.calls[0]?.[1]?.body as string;
    expect(JSON.parse(body.split('\n')[2] ?? '')).toMatchObject({
      tags: {
        runtime: 'jobs',
        org_id: 'org-1',
        evento: 'listing.published',
        fila: 'imobiliary-prod-listing-published',
      },
      exception: { values: [{ type: 'RangeError', value: 'lead [telefone]' }] },
    });
    expect(JSON.stringify(logged)).not.toContain('98765');
  });

  it('sem DSN, registra no console estruturado, sem chamar ninguém', async () => {
    await run({});
    expect(send).not.toHaveBeenCalled();
    expect(logged).toContainEqual(
      expect.objectContaining({
        outcome: 'erro-capturado',
        tipo: 'RangeError',
        tags: expect.objectContaining({ org_id: 'org-1' }) as unknown,
      }),
    );
  });

  it('falha do cron também é registrada, e o erro segue', async () => {
    const controller = { cron: '* * * * *', scheduledTime: 0, noRetry: vi.fn() };
    await expect(worker.scheduled(controller, {} as Env)).rejects.toThrow('Cron sem rota');
    expect(logged).toContainEqual(
      expect.objectContaining({ tags: { runtime: 'jobs', cron: '* * * * *' } }),
    );
  });

  it('acha a organização também no aviso; evento sem organização fica sem a tag', () => {
    const notice = queueMessage(
      'notify.send',
      {
        destinatario: { tipo: 'gestores', orgId: 'org-9' },
        aviso: { modelo: 'vitrine_pausada' },
      },
      { id: 'a', ocorridoEm: '2026-12-02T12:00:00Z' },
    );
    expect(orgIdOf(notice)).toBe('org-9');
    expect(orgIdOf(sample('retention.run'))).toBeUndefined();
  });
});
