import { createDatabase } from '@imobiliary/db';
import { log } from '@imobiliary/observability';
import { queueMessage } from '@imobiliary/shared/contracts';
import { Pool } from 'pg';
import { type JobHandler, producer } from '../events';
import { executarCiclo, type Saidas } from './ciclo';

/** Teto de mensagens por `sendBatch` das Cloudflare Queues. */
const LOTE = 100;

export function saidasDoWorker(env: Env, agora: Date): Saidas {
  return {
    async publicar(evento, envios) {
      const mensagens = envios.map(({ id, dados }) => ({
        body: queueMessage(evento, dados as never, { id, ocorridoEm: agora.toISOString() }),
      }));
      for (let i = 0; i < mensagens.length; i += LOTE) {
        await producer(env, evento).sendBatch(mensagens.slice(i, i + LOTE));
      }
    },
    async apagarArquivos(chaves) {
      if (chaves.length) await env.MEDIA.delete(chaves);
    },
  };
}

/** E10-06: ciclo de vida dos anúncios (cron diário). */
export const onListingLifecycle: JobHandler<'listing.lifecycle'> = async ({ dados }, { env }) => {
  // O instante do disparo: reentrega atrasada nunca pausa nem apaga mais do que o cron faria.
  const agora = new Date(dados.scheduledTime);
  // Login do papel `imobiliary_jobs` (RLS), com o cache do Hyperdrive desligado (docs/db.md).
  const pool = new Pool({ connectionString: env.HYPERDRIVE.connectionString, max: 2 });
  pool.on('error', () => undefined);
  try {
    const saidas = saidasDoWorker(env, agora);
    const resumo = await executarCiclo({ db: createDatabase(pool), saidas, agora });
    log.info({ outcome: 'listing-lifecycle', ...resumo });
  } finally {
    await pool.end();
  }
};
