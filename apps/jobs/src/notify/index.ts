// Consumidor de `notify.send` (E11-04, RF-52).
import { createDatabase } from '@imobiliary/db';
import { Pool } from 'pg';
import { type JobHandler, producer } from '../events';
import { errorTracker, orgIdOf } from '../observability';
import { dependenciasDoAmbiente } from './ambiente';
import { type Falha, processarAviso } from './executar';
import { alertaDoWhatsapp } from './whatsapp';

class AvisoNaoEntregue extends Error {
  constructor({ canal, codigo }: Falha) {
    super(`Aviso não entregue por ${canal}: ${codigo}`);
    this.name = 'AvisoNaoEntregue';
  }
}

export const onNotifySend: JobHandler<'notify.send'> = async (message, { env }) => {
  // Login do papel `imobiliary_jobs` (RLS), com o cache do Hyperdrive desligado (docs/db.md).
  const pool = new Pool({ connectionString: env.HYPERDRIVE.connectionString, max: 4 });
  pool.on('error', () => undefined);
  const desfecho = await processarAviso(
    { db: createDatabase(pool), ...dependenciasDoAmbiente(env) },
    message,
  ).finally(() => pool.end());

  const tags = { runtime: 'jobs', org_id: orgIdOf(message), evento: message.tipo };
  for (const falha of desfecho.falhas.filter((f) => f.definitiva)) {
    await errorTracker(env).captureException(new AvisoNaoEntregue(falha), tags);
  }
  const alerta = alertaDoWhatsapp(desfecho, message);
  if (alerta) await producer(env, 'notify.send').send(alerta);
  // Espera exponencial: a mesma mensagem volta mais tarde, e esta é confirmada.
  if (desfecho.repetirEm !== undefined) {
    await producer(env, message.tipo).send(message, { delaySeconds: desfecho.repetirEm });
  }
};
