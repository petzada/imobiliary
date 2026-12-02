// Sobe o Worker no workerd local, com filas simuladas: cron → fila → consumidor.
import { join } from 'node:path';
import { listing, listingPhoto } from '@imobiliary/db';
import { connectAs, connectTestDatabase } from '@imobiliary/db/testing';
import { queueMessage } from '@imobiliary/shared/contracts';
import { eq } from 'drizzle-orm';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { producer, EVENTS } from '../src/events';
import { criarOrganizacao, criarTrabalho, lerTrabalho } from './ai-apoio';
import { sample } from './samples';

// Banco no Neon e workerd local: folga para máquina carregada.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 });

/** A mesma variável de `scripts/local-env.mjs`: aponta o Hyperdrive local para o banco. */
const HYPERDRIVE_VAR = 'CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE';

const server = createTestHarness({
  root: join(import.meta.dirname, '..'),
  // Chave vazia mesmo que a máquina tenha uma: teste nunca chama a API paga.
  workers: [{ configPath: 'wrangler.jsonc', env: 'dev', vars: { ANTHROPIC_API_KEY: '' } }],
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

  it('listing.lifecycle pausa o anúncio parado e esvazia a lixeira vencida', async () => {
    const { orgId, userId, listingId } = await criarOrganizacao(database.db, 'ciclo');
    const haDias = (dias: number) => new Date(Date.now() - dias * 86_400_000);
    const base = { orgId, responsavelId: userId };
    await database.db.insert(listing).values([
      { ...base, id: 'parado', codigo: 'PARADO', status: 'publicado', atualizadoEm: haDias(91) },
      { ...base, id: 'lixo', codigo: 'LIXO', excluidoEm: haDias(31) },
    ]);
    await database.db
      .insert(listingPhoto)
      .values({ orgId, listingId: 'lixo', r2Key: 'ciclo/lixo/1' });
    const env = await server.getWorker<Env>().getEnv();
    await env.MEDIA.put('ciclo/lixo/1', 'foto');
    const scheduledTime = Date.now();
    const meta = { id: 'ciclo-no-worker', ocorridoEm: new Date(scheduledTime).toISOString() };
    await producer(env, 'listing.lifecycle').send(
      queueMessage('listing.lifecycle', { scheduledTime }, meta),
    );

    await vi.waitFor(
      async () => {
        const linhas = await database.db.select().from(listing).where(eq(listing.orgId, orgId));
        expect(linhas.map((l) => [l.id, l.status]).sort()).toEqual(
          [
            [listingId, 'rascunho'],
            ['parado', 'pausado'],
          ].sort(),
        );
        expect(await env.MEDIA.head('ciclo/lixo/1')).toBeNull();
      },
      { timeout: 60_000, interval: 500 },
    );
    // Os avisos chegam à fila `notify.send` dentro do contrato.
    await vi.waitFor(() => expect(logs()).toMatch(/'notify.send'[^}]*outcome: 'ack'/), {
      timeout: 60_000,
      interval: 200,
    });
    expect(logs()).not.toMatch(/'notify.send'[^}]*outcome: '(invalid|retry)'/);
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
