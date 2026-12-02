import { join } from 'node:path';
import { unstable_readConfig } from 'wrangler';
import { describe, expect, it } from 'vitest';
import { crons } from '../src/cron';
import { EVENTS } from '../src/events';

const read = (app: string, env: string) =>
  unstable_readConfig({
    config: join(import.meta.dirname, '..', '..', app, 'wrangler.jsonc'),
    env,
  });

describe.each(['dev', 'preview', 'prod'])('ambiente %s', (env) => {
  const jobs = read('jobs', env);
  const queues = EVENTS.map((event) => `imobiliary-${env}-${event.replace('.', '-')}`);

  it('consome todas as filas, com fila morta', () => {
    expect(jobs.queues.consumers?.map((c) => c.queue)).toEqual(queues);
    for (const consumer of jobs.queues.consumers ?? []) {
      expect(consumer.dead_letter_queue).toBe(`imobiliary-${env}-dlq`);
    }
  });

  it('publica em todas as filas', () => {
    expect(jobs.queues.producers?.map((p) => [p.binding, p.queue])).toEqual(
      EVENTS.map((event, i) => [`QUEUE_${event.replace('.', '_').toUpperCase()}`, queues[i]]),
    );
  });

  it('só publica no app em filas que alguém consome', () => {
    for (const { queue } of read('web', env).queues.producers ?? []) {
      expect(queues).toContain(queue);
    }
  });

  it('agenda exatamente os crons roteados', () => {
    expect(jobs.triggers.crons).toEqual(Object.keys(crons));
  });

  it('declara R2 e Hyperdrive', () => {
    expect(jobs.r2_buckets.map((b) => b.binding)).toEqual(['MEDIA', 'EXPORTS']);
    expect(jobs.hyperdrive.map((h) => h.binding)).toEqual(['HYPERDRIVE']);
  });
});
