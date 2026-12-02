// O webhook do Asaas no app construído (workerd): token das variáveis, Hyperdrive do papel de
// jobs e o Asaas falso do modo local.
import { join } from 'node:path';
import { webhookEvent } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HYPERDRIVE_VAR } from '../../../scripts/local-env.mjs';
import { TOKEN } from './billing-apoio';

// Banco no Neon e workerd local: folga para máquina carregada.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 300_000 });

const worker = (vars: Record<string, string>) =>
  createTestHarness({
    root: join(import.meta.dirname, '..'),
    workers: [{ configPath: 'dist/server/wrangler.json', vars }],
  });
const local = worker({ AUTH_MODO: 'local', ASAAS_WEBHOOK_TOKEN: TOKEN });
const semChave = worker({ ASAAS_WEBHOOK_TOKEN: TOKEN });
const JOBS = `${HYPERDRIVE_VAR}_JOBS`;
let database: TestDatabase;
let login: Awaited<ReturnType<typeof connectAs>> | undefined;

beforeAll(async () => {
  database = await createTestDatabase();
  login = await connectAs(database.url, 'jobs');
  process.env[JOBS] = login.url;
  await Promise.all([local.listen(), semChave.listen()]);
});

afterAll(async () => {
  await Promise.all([local.close(), semChave.close()]);
  delete process.env[JOBS];
  await login?.close();
  await database?.drop();
});

const evento = { id: 'evt_worker', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_alheio' } };

const enviar = (alvo: typeof local, headers: Record<string, string>) =>
  alvo.fetch('http://localhost/api/webhooks/asaas', {
    method: 'POST',
    headers,
    body: JSON.stringify(evento),
  });

describe('POST /api/webhooks/asaas', () => {
  it('exige o token e grava o evento uma vez', async () => {
    expect((await enviar(local, {})).status).toBe(401);
    for (let i = 0; i < 2; i++) {
      const resposta = await enviar(local, { 'asaas-access-token': TOKEN });
      expect(resposta.status).toBe(200);
      expect(await resposta.json()).toEqual({ ok: true });
    }
    const recebidos = await database.db.select().from(webhookEvent);
    expect(recebidos.map((e) => [e.fonte, e.eventoId])).toEqual([['asaas', 'evt_worker']]);
  });

  it('fora do modo local e sem chave do Asaas, pede reentrega', async () => {
    const resposta = await enviar(semChave, { 'asaas-access-token': TOKEN });
    expect(resposta.status).toBe(503);
    expect(resposta.headers.get('retry-after')).toBe('60');
  });
});
