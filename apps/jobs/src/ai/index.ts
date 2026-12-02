import { createDatabase } from '@imobiliary/db';
import { Pool } from 'pg';
import { type JobContext, type JobHandler, type Message, producer } from '../events';
import { errorTracker } from '../observability';
import { type AmbienteDeIa, clienteDoAmbiente, modeloDoAmbiente } from './ambiente';
import { executarTrabalho } from './executar';
import { type Tarefa, tarefaDeFotos, tarefaDeTexto } from './tarefas';

class AlertaDeGastoDaIa extends Error {
  constructor(gastoUsd: number, mes: string) {
    super(`Gasto de IA da organização passou de 80% do teto: US$ ${gastoUsd.toFixed(2)} em ${mes}`);
    this.name = 'AlertaDeGastoDaIa';
  }
}

async function processar(
  message: Message<'ai.text' | 'ai.photos'>,
  { env }: JobContext,
  tarefa: Tarefa,
) {
  const ambiente = env as unknown as AmbienteDeIa;
  // Login do papel `imobiliary_jobs` (RLS), com o cache do Hyperdrive desligado (docs/db.md).
  const pool = new Pool({ connectionString: env.HYPERDRIVE.connectionString, max: 2 });
  pool.on('error', () => undefined);
  const desfecho = await executarTrabalho(
    {
      db: createDatabase(pool),
      cliente: clienteDoAmbiente(ambiente),
      modelo: modeloDoAmbiente(ambiente, tarefa.tipo),
      tarefa,
    },
    message.dados,
  ).finally(() => pool.end());

  const tags = { runtime: 'jobs', org_id: message.dados.orgId, evento: message.tipo };
  const { alerta, falha, segundos } = desfecho;
  if (alerta) {
    const erro = new AlertaDeGastoDaIa(alerta.gastoUsd, alerta.mes);
    await errorTracker(env).captureException(erro, tags);
  }
  if (falha) await errorTracker(env).captureException(falha, tags);
  // Reentrega com espera: a mesma mensagem volta mais tarde, e esta é confirmada.
  if (desfecho.fim === 'adiado') {
    await producer(env, message.tipo).send(message, { delaySeconds: segundos });
  }
}

/** E14-03: pede a análise da foto processada. */
export const onPhotoReady: JobHandler = () => Promise.resolve();

/** Gera o texto do anúncio (checagens e entorno: E14-02). */
export const onAiText: JobHandler<'ai.text'> = (message, context) =>
  processar(message, context, tarefaDeTexto);

/** Classifica as fotos (E14-03; até lá o trabalho termina como indisponível). */
export const onAiPhotos: JobHandler<'ai.photos'> = (message, context) =>
  processar(message, context, tarefaDeFotos);
