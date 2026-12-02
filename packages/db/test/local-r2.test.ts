// R2 local do seed: grava de verdade no Miniflare, numa pasta temporária.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { workspaceRoot } from '../src/env';
import { localR2Dir, openLocalR2 } from '../src/seed/local-r2';

const dir = mkdtempSync(join(tmpdir(), 'imobiliary-r2-'));
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

describe('R2 local', () => {
  it('grava e relê depois de reabrir', async () => {
    const body = new Uint8Array([1, 2, 3]);
    const first = await openLocalR2(dir);
    await first.put('demo/a1/foto', body, { contentType: 'image/jpeg' });
    await first.close();
    const second = await openLocalR2(dir);
    try {
      expect(await second.get('demo/a1/foto')).toEqual({ body, contentType: 'image/jpeg' });
    } finally {
      await second.close();
    }
  });

  it('usa a mesma pasta de apps/tiles', () => {
    const caller = resolve(dir, 'chamador');
    const env = { INIT_CWD: caller };
    expect(localR2Dir({ env, persistTo: 'x' })).toBe(join(caller, 'x'));
    expect(localR2Dir({ env: { ...env, PIPELINE_CACHE: 'c' } })).toBe(join(caller, 'c', 'r2'));
    expect(localR2Dir({ env, root: dir })).toBe(join(dir, 'pipeline', '.cache', 'r2'));
  });

  it('o bucket é o MEDIA de desenvolvimento de apps/web', () => {
    const read = (file: string) => readFileSync(join(workspaceRoot, file), 'utf8');
    const bucket = '"bucket_name": "imobiliary-dev-media"';
    expect(read('packages/db/r2-local.wrangler.jsonc')).toContain(bucket);
    expect(read('apps/web/wrangler.jsonc')).toContain(bucket);
  });
});
