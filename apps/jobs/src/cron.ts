// O cron só publica o evento; quem trabalha é o consumidor da fila (com reentrega).
import { publish } from './events';

type CronEvent = 'retention.run' | 'listing.lifecycle';

/** Horários em UTC. Precisam ser os mesmos de `triggers.crons` no wrangler.jsonc. */
export const crons: Readonly<Record<string, CronEvent>> = {
  '0 6 * * *': 'retention.run', // 03:00 em São Paulo
  '0 11 * * *': 'listing.lifecycle', // 08:00 em São Paulo
};

export async function schedule(controller: ScheduledController, env: Env): Promise<void> {
  const event = crons[controller.cron];
  if (!event) throw new Error(`Cron sem rota: ${controller.cron}`);
  const { scheduledTime } = controller;
  // Mesmo disparo, mesmo id: o consumidor reconhece a repetição.
  await publish(
    env,
    event,
    { scheduledTime },
    {
      id: `${event.replace('.', '-')}-${scheduledTime}`,
      ocorridoEm: new Date(scheduledTime).toISOString(),
    },
  );
}
