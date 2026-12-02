// `POST /api/webhooks/whatsmiau` no Worker: variáveis, Hyperdrive e fila.
import '@tanstack/react-start/server-only';
import { createDatabase, type Database } from '@imobiliary/db';
import { log } from '@imobiliary/observability';
import { apiError, ERRORS } from '@imobiliary/shared/contracts';
import { env } from 'cloudflare:workers';
import { Client } from 'pg';

import { captureError } from '../observability/report';
import { atenderWhatsmiau } from './whatsmiau';

interface Variaveis {
  /** Segredo (`wrangler secret`; local: `.dev.vars`), o mesmo do header configurado no WhatsMiau. */
  WHATSMIAU_WEBHOOK_SECRET?: string;
  WHATSMIAU_INSTANCE?: string;
}

/** Login do papel da aplicação; `webhook_event` não tem organização. */
async function comBanco<T>(usar: (db: Database) => Promise<T>) {
  const client = new Client({
    connectionString: env.HYPERDRIVE.connectionString,
    connectionTimeoutMillis: 10_000,
    query_timeout: 10_000,
  });
  await client.connect();
  try {
    return await usar(createDatabase(client));
  } finally {
    await client.end();
  }
}

export async function whatsmiauWebhookHandler({ request }: { request: Request }) {
  const vars = env as unknown as Variaveis;
  try {
    return await atenderWhatsmiau(request, {
      segredo: vars.WHATSMIAU_WEBHOOK_SECRET,
      instancia: vars.WHATSMIAU_INSTANCE,
      comBanco,
      publicar: (mensagem) => env.QUEUE_NOTIFY_SEND.send(mensagem),
    });
  } catch (error) {
    // Só o tipo: a mensagem do erro poderia repetir parte do corpo.
    const tipo = error instanceof Error ? error.name : typeof error;
    log.error({ outcome: 'webhook-whatsmiau-falhou', error: tipo });
    captureError(new Error(`Webhook do WhatsMiau falhou: ${tipo}`), { origem: 'whatsmiau' });
    return Response.json(apiError('servico_indisponivel'), {
      status: ERRORS.servico_indisponivel.status,
    });
  }
}
