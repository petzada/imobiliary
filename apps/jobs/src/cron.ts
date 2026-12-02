// O cron só publica o evento; quem trabalha é o consumidor da fila (com reentrega).
import { producer, type EventName } from './events';

/** Horários em UTC. Precisam ser os mesmos de `triggers.crons` no wrangler.jsonc. */
export const crons: Readonly<Record<string, EventName>> = {
  '0 6 * * *': 'retention.run', // 03:00 em São Paulo
  '0 11 * * *': 'listing.lifecycle', // 08:00 em São Paulo
};

export async function schedule(controller: ScheduledController, env: Env): Promise<void> {
  const event = crons[controller.cron];
  if (!event) throw new Error(`Cron sem rota: ${controller.cron}`);
  await producer(env, event).send({ scheduledTime: controller.scheduledTime });
}
