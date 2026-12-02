/// <reference types="node" />
// Bucket de backups no R2 simulado do Miniflare, na mesma pasta do R2 local do seed. É um bucket
// separado do de fotos: o dump tem dados pessoais e o segredo da localização.
import { join, resolve } from 'node:path';
import { getPlatformProxy } from 'wrangler';
import { localR2Dir } from '../seed/local-r2';
import type { BackupStore } from './store';

const CONFIG = resolve(import.meta.dirname, '../../r2-local.wrangler.jsonc');

interface Bucket {
  put(key: string, body: Uint8Array): Promise<unknown>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  list(options: { prefix: string; cursor?: string }): Promise<{
    objects: { key: string }[];
    truncated: boolean;
    cursor?: string;
  }>;
  delete(keys: string[]): Promise<void>;
}

export async function openLocalBackupStore(persist = localR2Dir()): Promise<BackupStore> {
  const platform = await getPlatformProxy<{ BACKUPS: Bucket }>({
    configPath: CONFIG,
    persist: { path: join(persist, 'v3') },
    remoteBindings: false,
    envFiles: [],
  });
  const bucket = platform.env.BACKUPS;
  return {
    async put(key, body) {
      await bucket.put(key, body);
    },
    async get(key) {
      const object = await bucket.get(key);
      return object ? new Uint8Array(await object.arrayBuffer()) : null;
    },
    async keys(prefix) {
      const keys: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await bucket.list({ prefix, cursor });
        keys.push(...page.objects.map((object) => object.key));
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor);
      return keys;
    },
    async delete(keys) {
      // O R2 apaga até 1.000 chaves por chamada.
      for (let i = 0; i < keys.length; i += 1000) await bucket.delete(keys.slice(i, i + 1000));
    },
    close: () => platform.dispose(),
  };
}
