// Ligação do webhook do Asaas com o Worker: variáveis e o Hyperdrive do papel de jobs, único que
// grava cobrança (`docs/db.md`). Só este domínio usa esse binding no app.
import '@tanstack/react-start/server-only';
import { createDatabase } from '@imobiliary/db';
import { log } from '@imobiliary/observability';
import { env } from 'cloudflare:workers';
import { Client } from 'pg';

import { ehModoLocal, type VariaveisAuth } from '../auth/config';
import { captureError } from '../observability/report';
import { criarAsaas, type VariaveisAsaas } from './ambiente';
import { processarEvento, receberWebhookAsaas } from './webhook';

type Ambiente = VariaveisAsaas & VariaveisAuth & { HYPERDRIVE_JOBS: { connectionString: string } };

export function asaasWebhookHandler({ request }: { request: Request }): Promise<Response> {
  const vars = env as unknown as Ambiente;
  const local = ehModoLocal(vars, new URL(request.url));
  return receberWebhookAsaas(request, {
    token: vars.ASAAS_WEBHOOK_TOKEN,
    async aplicar(evento) {
      const asaas = criarAsaas(vars, local);
      const client = new Client({
        connectionString: vars.HYPERDRIVE_JOBS.connectionString,
        connectionTimeoutMillis: 10_000,
        query_timeout: 30_000,
      });
      await client.connect();
      try {
        const resultado = await processarEvento(evento, { asaas, jobs: createDatabase(client) });
        log.info({ outcome: `asaas-${resultado}`, event: evento.event });
        return resultado;
      } finally {
        await client.end();
      }
    },
    aoFalhar(erro) {
      // A mensagem do banco ou do Asaas pode trazer dados: só o tipo vai para o log.
      log.error({
        outcome: 'asaas-falhou',
        error: erro instanceof Error ? erro.name : typeof erro,
      });
      captureError(erro, { origem: 'asaas' });
    },
  });
}
