import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { schedule } from '../src/cron';
import { eventFromQueue, EVENTS, type JobHandler } from '../src/events';
import { consume, subscribers, type Subscribers } from '../src/router';

const env = {} as Env;
const message = (id: string, body: unknown = {}) => ({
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
const only = (...handlers: JobHandler[]): Subscribers => ({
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

  it('entrega o corpo a todos os consumidores e confirma', async () => {
    const first = vi.fn<JobHandler>(() => Promise.resolve());
    const second = vi.fn<JobHandler>(() => Promise.resolve());
    const m = message('1', { id: 'a' });
    await run(batch('imobiliary-dev-listing-published', [m]), only(first, second));
    for (const handler of [first, second]) {
      expect(handler).toHaveBeenCalledWith({ id: 'a' }, { env, messageId: '1', attempts: 1 });
    }
    expect(m.ack).toHaveBeenCalledOnce();
    expect(m.retry).not.toHaveBeenCalled();
  });

  it('pede reentrega só da mensagem que falhou, sem dado pessoal no log', async () => {
    const failing: JobHandler = (body) => {
      if (body === 'ruim') throw new TypeError('maria@exemplo.com');
      return Promise.resolve();
    };
    const other = vi.fn<JobHandler>(() => Promise.resolve());
    const bad = message('1', 'ruim');
    const good = message('2', 'boa');
    await run(batch('imobiliary-dev-listing-published', [bad, good]), only(failing, other));
    expect(bad.retry).toHaveBeenCalledOnce();
    expect(bad.ack).not.toHaveBeenCalled();
    expect(good.ack).toHaveBeenCalledOnce();
    expect(other).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(logged)).toContain('TypeError');
    expect(JSON.stringify(logged)).not.toMatch(/maria|ruim/);
  });

  it('devolve o lote de uma fila desconhecida', async () => {
    const b = batch('imobiliary-dev-outra', [message('1')]);
    await run(b);
    expect(b.retryAll).toHaveBeenCalledOnce();
  });
});

describe('cron', () => {
  it('publica o evento do horário', async () => {
    const send = vi.fn(() => Promise.resolve());
    await schedule({ cron: '0 11 * * *', scheduledTime: 42, noRetry: vi.fn() }, {
      QUEUE_LISTING_LIFECYCLE: { send },
    } as unknown as Env);
    expect(send).toHaveBeenCalledWith({ scheduledTime: 42 });
  });

  it('falha em horário sem rota', async () => {
    await expect(
      schedule({ cron: '* * * * *', scheduledTime: 0, noRetry: vi.fn() }, env),
    ).rejects.toThrow('Cron sem rota');
  });
});
