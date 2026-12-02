// Filas do PRD §10.5.5. Nomes de evento e formato das mensagens são o contrato do E02-06.
import {
  QUEUE_PAYLOADS,
  queueMessage,
  type QueueEventName,
  type QueueMessage,
} from '@imobiliary/shared/contracts';

export type EventName = QueueEventName;

/** Na ordem do contrato; o wrangler.jsonc declara as filas na mesma ordem. */
export const EVENTS = Object.keys(QUEUE_PAYLOADS) as EventName[];

/** Mensagem já validada de um evento: envelope `v1` com `dados`. */
export type Message<E extends EventName = EventName> = Extract<QueueMessage, { tipo: E }>;

export interface JobContext {
  env: Env;
  /** Id do transporte. Para idempotência, use o `id` da mensagem. */
  messageId: string;
  /** Começa em 1 e cresce a cada reentrega. */
  attempts: number;
}

/**
 * Consumidor de um domínio. Precisa ser idempotente: se outro consumidor do mesmo
 * evento falhar, a mensagem volta e todos rodam de novo. Lançar erro pede reentrega.
 */
export type JobHandler<E extends EventName = EventName> = (
  message: Message<E>,
  context: JobContext,
) => Promise<void>;

type BindingName<E extends string> = E extends `${infer Domain}.${infer Action}`
  ? `QUEUE_${Uppercase<Domain>}_${Uppercase<Action>}`
  : never;

/** Fila de um evento. Para publicar, use `publish`, que monta e valida o envelope. */
export function producer(env: Env, event: EventName): Queue {
  return env[`QUEUE_${event.replace('.', '_').toUpperCase()}` as BindingName<EventName>];
}

/** Publica `dados` no envelope do contrato. Dados fora do contrato lançam erro. */
export async function publish<E extends EventName>(
  env: Env,
  event: E,
  dados: Parameters<typeof queueMessage<E>>[1],
  meta: Partial<Parameters<typeof queueMessage<E>>[2]> = {},
): Promise<void> {
  const message = queueMessage<E>(event, dados, {
    id: meta.id ?? crypto.randomUUID(),
    ocorridoEm: meta.ocorridoEm ?? new Date().toISOString(),
  });
  await producer(env, event).send(message);
}

/** A fila de um evento se chama `imobiliary-<ambiente>-<evento com hífen>`. */
export function eventFromQueue(queue: string): EventName | undefined {
  const slug = /^imobiliary-(?:dev|preview|prod)-(.+)$/.exec(queue)?.[1];
  return EVENTS.find((event) => event.replace('.', '-') === slug);
}
