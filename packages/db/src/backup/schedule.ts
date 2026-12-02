/// <reference types="node" />
// Quem dispara o backup. O `pg_dump` não roda num Worker: o disparo fica atrás desta interface.
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { BackupNotifier } from './layout';

export interface BackupScheduler {
  run(job: () => Promise<unknown>, signal?: AbortSignal): Promise<void>;
}

/** Uma execução: o relógio é de fora (cron da máquina, agendador do sistema, CI). */
export const once: BackupScheduler = {
  async run(job) {
    await job();
  },
};

/** 02:00 em São Paulo. */
export const DEFAULT_HOUR_UTC = 5;

export function nextRun(now: Date, hourUtc: number) {
  const next = new Date(now);
  next.setUTCHours(hourUtc, 0, 0, 0);
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next;
}

export interface DailyOptions {
  hourUtc?: number;
  now?: () => Date;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<unknown>;
}

/** Processo que fica ligado e roda uma vez por dia. Uma falha não para o agendamento. */
export function daily({
  hourUtc = DEFAULT_HOUR_UTC,
  now = () => new Date(),
  sleep = (ms, signal) => delay(ms, undefined, { signal }),
}: DailyOptions = {}): BackupScheduler {
  if (!(Number.isInteger(hourUtc) && hourUtc >= 0 && hourUtc < 24)) {
    throw new Error('A hora do backup (UTC) vai de 0 a 23.');
  }
  return {
    async run(job, signal) {
      while (!signal?.aborted) {
        const at = nextRun(now(), hourUtc);
        try {
          await sleep(at.getTime() - now().getTime(), signal);
        } catch (error) {
          if (signal?.aborted) return;
          throw error;
        }
        // O próprio trabalho avisa a falha.
        await job().catch((error: unknown) =>
          console.error(error instanceof Error ? error.message : error),
        );
      }
    },
  };
}

/** Aviso local: saída de erro e uma linha no arquivo. Nada sai da máquina. */
export function logNotifier(file: string): BackupNotifier {
  return {
    notify(alert) {
      console.error(`AVISO DE BACKUP (${alert.tipo}): ${alert.mensagem}`);
      mkdirSync(dirname(file), { recursive: true });
      appendFileSync(file, `${JSON.stringify(alert)}\n`);
      return Promise.resolve();
    },
  };
}
