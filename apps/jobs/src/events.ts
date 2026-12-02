// Filas do PRD §10.5.5. O formato das mensagens é contrato do E02-06: até lá, `unknown`
// e cada consumidor valida o que recebe.
export const EVENTS = [
  'photo.process',
  'photo.ready',
  'listing.changed',
  'listing.published',
  'ai.text',
  'ai.photos',
  'notify.send',
  'coverage.expand',
  'coverage.published',
  'poi.updated',
  'import.run',
  'retention.run',
  'listing.lifecycle',
] as const;

export type EventName = (typeof EVENTS)[number];

export interface JobContext {
  env: Env;
  messageId: string;
  /** Começa em 1 e cresce a cada reentrega. */
  attempts: number;
}

/**
 * Consumidor de um domínio. Precisa ser idempotente: se outro consumidor do mesmo
 * evento falhar, a mensagem volta e todos rodam de novo. Lançar erro pede reentrega.
 */
export type JobHandler = (body: unknown, context: JobContext) => Promise<void>;

type BindingName<E extends string> = E extends `${infer Domain}.${infer Action}`
  ? `QUEUE_${Uppercase<Domain>}_${Uppercase<Action>}`
  : never;

/** Fila para publicar um evento: `producer(env, 'notify.send').send(...)`. */
export function producer(env: Env, event: EventName): Queue {
  return env[`QUEUE_${event.replace('.', '_').toUpperCase()}` as BindingName<EventName>];
}

/** A fila de um evento se chama `imobiliary-<ambiente>-<evento com hífen>`. */
export function eventFromQueue(queue: string): EventName | undefined {
  const slug = /^imobiliary-(?:dev|preview|prod)-(.+)$/.exec(queue)?.[1];
  return EVENTS.find((event) => event.replace('.', '-') === slug);
}
