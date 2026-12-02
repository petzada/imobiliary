import { join } from 'node:path';
import { unstable_readConfig } from 'wrangler';
import { describe, expect, it } from 'vitest';

const config = join(import.meta.dirname, '..', 'wrangler.jsonc');

describe.each(['dev', 'preview', 'prod'])('ambiente %s', (env) => {
  const read = unstable_readConfig({ config, env });
  const prefix = `imobiliary-${env}-`;

  it('declara R2, Hyperdrive e filas com recursos próprios', () => {
    expect(read.r2_buckets.map((b) => b.binding)).toEqual(['MEDIA', 'EXPORTS']);
    expect(read.r2_buckets.every((b) => b.bucket_name?.startsWith(prefix))).toBe(true);
    const hyperdrives = ['HYPERDRIVE', 'HYPERDRIVE_AUTH', 'HYPERDRIVE_JOBS'];
    expect(read.hyperdrive.map((h) => h.binding)).toEqual(hyperdrives);
    expect(read.hyperdrive.map((h) => h.id)).toEqual(
      hyperdrives.map((nome) => `PLACEHOLDER_${nome}_ID_${env.toUpperCase()}`),
    );
    expect(read.queues.producers).toHaveLength(12);
  });

  it('aponta o Asaas de produção só em produção', () => {
    expect(read.vars.ASAAS_AMBIENTE).toBe(
      { dev: undefined, preview: 'sandbox', prod: 'producao' }[env],
    );
  });

  it('liga os stubs de demonstração só fora de produção', () => {
    expect(read.vars.STUBS).toBe(env === 'prod' ? undefined : 'demo');
  });

  it('nomeia cada fila pelo binding e pelo ambiente', () => {
    for (const { binding, queue } of read.queues.producers ?? []) {
      expect(queue).toBe(prefix + binding.replace('QUEUE_', '').toLowerCase().replaceAll('_', '-'));
    }
  });
});
