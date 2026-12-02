// Sobe o Worker no workerd local, com filas simuladas: cron → fila → consumidor.
import { join } from 'node:path';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { producer, EVENTS } from '../src/events';
import { sample } from './samples';

// Os testes sobem o workerd: folga para máquina carregada.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const server = createTestHarness({
  root: join(import.meta.dirname, '..'),
  workers: [{ configPath: 'wrangler.jsonc', env: 'dev' }],
});

beforeAll(async () => {
  await server.listen();
});
afterAll(() => server.close());

const logs = () =>
  server
    .getLogs()
    .map((log) => log.message)
    .join('\n');

const acked = (event: string) =>
  vi.waitFor(() => expect(logs()).toMatch(new RegExp(`'${event}'[^}]*outcome: 'ack'`)), {
    timeout: 60_000,
    interval: 200,
  });

describe('Worker de filas', () => {
  it.each([
    ['0 6 * * *', 'retention.run'],
    ['0 11 * * *', 'listing.lifecycle'],
  ])('cron %s chega ao consumidor de %s', async (cron, event) => {
    await expect(server.getWorker().scheduled({ cron })).resolves.toMatchObject({
      outcome: 'ok',
    });
    await acked(event);
  });

  it('entrega uma mensagem de cada fila ao consumidor', async () => {
    const env = await server.getWorker<Env>().getEnv();
    await Promise.all(EVENTS.map((event) => producer(env, event).send(sample(event))));
    await Promise.all(EVENTS.map(acked));
  });

  it('não confirma mensagem fora do contrato', async () => {
    const env = await server.getWorker<Env>().getEnv();
    await producer(env, 'export.run').send({});
    await vi.waitFor(() => expect(logs()).toMatch(/'export.run'[^}]*outcome: 'invalid'/), {
      timeout: 60_000,
      interval: 200,
    });
  });
});
