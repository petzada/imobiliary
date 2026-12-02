import { QueueMessage } from '@imobiliary/shared/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { schedule } from '../src/cron';
import { eventFromQueue, EVENTS, publish, type JobHandler } from '../src/events';
import { consume, subscribers, type Subscribers } from '../src/router';
import { sample, samples } from './samples';

const env = {} as Env;
const published = sample('listing.published');
const message = (id: string, body: unknown = published) => ({
  id,
  body,
  attempts: 1,
  timestamp: new Date(),
  ack: vi.fn(),
  retry: vi.fn(),
});
const batch = (queue: string, messages: ReturnType<typeof message>[]) => ({
  queue,
  messages,
  ackAll: vi.fn(),
  retryAll: vi.fn(),
});
const run = (b: ReturnType<typeof batch>, routes?: Subscribers) =>
  consume(b as unknown as MessageBatch, env, routes);
const only = (...handlers: JobHandler<'listing.published'>[]): Subscribers => ({
  ...subscribers,
  'listing.published': handlers,
});

const logged: unknown[] = [];
beforeEach(() => {
  logged.length = 0;
  for (const level of ['log', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation((entry) => void logged.push(entry));
  }
});
afterEach(() => vi.restoreAllMocks());

describe('roteamento das filas', () => {
  it.each(EVENTS)('%s tem fila reconhecida e consumidor', (event) => {
    expect(eventFromQueue(`imobiliary-prod-${event.replace('.', '-')}`)).toBe(event);
    expect(subscribers[event].length).toBeGreaterThan(0);
  });

  it('entrega a mensagem validada a todos os consumidores e confirma', async () => {
    const first = vi.fn(() => Promise.resolve());
    const second = vi.fn(() => Promise.resolve());
    const m = message('1');
    await run(batch('imobiliary-dev-listing-published', [m]), only(first, second));
    for (const handler of [first, second]) {
      expect(handler).toHaveBeenCalledWith(published, { env, messageId: '1', attempts: 1 });
    }
    expect(m.ack).toHaveBeenCalledOnce();
    expect(m.retry).not.toHaveBeenCalled();
  });

  it('pede reentrega só da mensagem que falhou, sem dado pessoal no log', async () => {
    const failing: JobHandler<'listing.published'> = ({ id }) => {
      if (id === 'ruim') throw new TypeError('maria@exemplo.com');
      return Promise.resolve();
    };
    const other = vi.fn(() => Promise.resolve());
    const bad = message('1', { ...published, id: 'ruim' });
    const good = message('2');
    await run(batch('imobiliary-dev-listing-published', [bad, good]), only(failing, other));
    expect(bad.retry).toHaveBeenCalledOnce();
    expect(bad.ack).not.toHaveBeenCalled();
    expect(good.ack).toHaveBeenCalledOnce();
    expect(other).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(logged)).toContain('TypeError');
    expect(JSON.stringify(logged)).not.toMatch(/maria|ruim/);
  });

  it.each([
    ['sem envelope', samples['listing.published']],
    ['com campo a mais', { ...published, dados: { ...published.dados, nome: 'maria' } }],
    ['de outro evento', sample('listing.changed')],
    ['de outra versão', { ...published, v: 'v2' }],
  ])('mensagem %s não chega ao consumidor e volta para a fila', async (_, body) => {
    const handler = vi.fn(() => Promise.resolve());
    const m = message('1', body);
    await run(batch('imobiliary-dev-listing-published', [m]), only(handler));
    expect(handler).not.toHaveBeenCalled();
    expect(m.retry).toHaveBeenCalledOnce();
    expect(m.ack).not.toHaveBeenCalled();
    expect(logged).toEqual([
      { event: 'listing.published', messageId: '1', attempts: 1, outcome: 'invalid' },
    ]);
  });

  it('devolve o lote de uma fila desconhecida', async () => {
    const b = batch('imobiliary-dev-outra', [message('1')]);
    await run(b);
    expect(b.retryAll).toHaveBeenCalledOnce();
  });
});

const queue = (binding: string) => {
  const send = vi.fn((body: unknown) => Promise.resolve(body));
  return { send, env: { [binding]: { send } } as unknown as Env };
};

describe('publicação', () => {
  it('monta o envelope do contrato', async () => {
    const { send, env } = queue('QUEUE_EXPORT_RUN');
    await publish(env, 'export.run', samples['export.run']);
    const body = QueueMessage.parse(send.mock.calls[0]?.[0]);
    expect(body).toMatchObject({ v: 'v1', tipo: 'export.run', dados: samples['export.run'] });
  });

  it('não publica dados fora do contrato', async () => {
    const { send, env } = queue('QUEUE_EXPORT_RUN');
    await expect(publish(env, 'export.run', { orgId: 'org-1' } as never)).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });
});

describe('cron', () => {
  it('publica o evento do horário no envelope, com id estável', async () => {
    const { send, env } = queue('QUEUE_LISTING_LIFECYCLE');
    await schedule({ cron: '0 11 * * *', scheduledTime: 42, noRetry: vi.fn() }, env);
    expect(send).toHaveBeenCalledWith({
      v: 'v1',
      id: 'listing-lifecycle-42',
      tipo: 'listing.lifecycle',
      ocorridoEm: '1970-01-01T00:00:00.042Z',
      dados: { scheduledTime: 42 },
    });
  });

  it('falha em horário sem rota', async () => {
    await expect(
      schedule({ cron: '* * * * *', scheduledTime: 0, noRetry: vi.fn() }, env),
    ).rejects.toThrow('Cron sem rota');
  });
});
