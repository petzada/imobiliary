// O cron publica o evento e quem trabalha é o consumidor da fila (com reentrega). A exceção é a
// conferência da fila do CRECI, que não tem evento no contrato: o cron confere e avisa pela fila.
import { conferirFilaDoCreci } from './creci';
import { publish } from './events';

type CronEvent = 'retention.run' | 'listing.lifecycle';

/** Horários em UTC. Precisam ser os mesmos de `triggers.crons` no wrangler.jsonc. */
export const crons: Readonly<Record<string, CronEvent | 'creci.atraso'>> = {
  '0 6 * * *': 'retention.run', // 03:00 em São Paulo
  '0 11 * * *': 'listing.lifecycle', // 08:00 em São Paulo
  '15 * * * *': 'creci.atraso', // de hora em hora (E16-01)
};

export async function schedule(controller: ScheduledController, env: Env): Promise<void> {
  const event = crons[controller.cron];
  if (!event) throw new Error(`Cron sem rota: ${controller.cron}`);
  const { scheduledTime } = controller;
  if (event === 'creci.atraso') return conferirFilaDoCreci(env, new Date(scheduledTime));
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
