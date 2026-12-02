// Sobe o Worker no workerd local, com filas simuladas: cron → fila → consumidor.
import { join } from 'node:path';
import { connectAs, connectTestDatabase } from '@imobiliary/db/testing';
import { queueMessage } from '@imobiliary/shared/contracts';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { producer, EVENTS } from '../src/events';
import { criarOrganizacao, criarTrabalho, lerTrabalho } from './ai-apoio';
import { avisosDe, criarImobiliaria } from './notify-apoio';
import { sample } from './samples';

// Banco no Neon e workerd local: folga para máquina carregada.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 });

/** A mesma variável de `scripts/local-env.mjs`: aponta o Hyperdrive local para o banco. */
const HYPERDRIVE_VAR = 'CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE';

const server = createTestHarness({
  root: join(import.meta.dirname, '..'),
  // Chaves vazias mesmo que a máquina tenha: teste nunca chama a API paga nem envia mensagem.
  workers: [
    {
      configPath: 'wrangler.jsonc',
      env: 'dev',
      vars: { ANTHROPIC_API_KEY: '', RESEND_API_KEY: '', VAPID_PRIVATE_KEY: '' },
    },
  ],
});

const database = connectTestDatabase();
/** Login temporário do papel de jobs: o dono do banco ignora o RLS e é recusado. */
let login: Awaited<ReturnType<typeof connectAs>> | undefined;

beforeAll(async () => {
  login = await connectAs(database.url, 'jobs');
  process.env[HYPERDRIVE_VAR] = login.url;
  await server.listen();
});
afterAll(async () => {
  await server.close();
  delete process.env[HYPERDRIVE_VAR];
  await login?.close();
  await database.close();
});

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

  it('ai.text sai da fila, passa pela IA gravada e fica no ai_job', async () => {
    const env = await server.getWorker<Env>().getEnv();
    const ids = await criarTrabalho(database.db, await criarOrganizacao(database.db, 'worker'));
    const meta = { id: ids.jobId, ocorridoEm: new Date().toISOString() };
    await producer(env, 'ai.text').send(queueMessage('ai.text', ids, meta));

    await vi.waitFor(
      async () => {
        expect(await lerTrabalho(database.db, ids.jobId)).toMatchObject({
          status: 'concluido',
          promptVersao: 'texto-v1',
          custoEstimado: 0.000152,
        });
      },
      { timeout: 60_000, interval: 500 },
    );
  });

  // RF-52: do evento ao aviso entregue (canais falsos) em menos de 1 minuto.
  it('notify.send de um lead grava o aviso entregue em cada canal', async () => {
    const env = await server.getWorker<Env>().getEnv();
    const { orgId, corretor, leadId, listingId } = await criarImobiliaria(database.db, 'worker');
    const meta = { id: 'lead-no-worker', ocorridoEm: new Date().toISOString() };
    const dados = {
      destinatario: { tipo: 'usuario', orgId, userId: corretor },
      aviso: { modelo: 'lead_novo', leadId, listingId },
    } as const;
    await producer(env, 'notify.send').send(queueMessage('notify.send', dados, meta));

    await vi.waitFor(
      async () => {
        const linhas = await avisosDe(database.db, meta.id);
        const resumo = linhas.map((l) => `${l.canal}:${l.status}`).sort();
        // O WhatsApp ainda não tem canal neste ambiente: e-mail e notificação saem.
        expect(resumo).toEqual(['email:enviado', 'push:enviado', 'whatsapp:falhou']);
      },
      { timeout: 60_000, interval: 500 },
    );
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
