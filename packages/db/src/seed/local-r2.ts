/// <reference types="node" />
// R2 simulado do Miniflare, persistido na mesma pasta que `apps/tiles` usa (README de lá), para
// os `wrangler dev` de todas as worktrees enxergarem os arquivos. Nunca toca recurso remoto.
import { join, resolve } from 'node:path';
import { getPlatformProxy } from 'wrangler';
import { mainRepositoryRoot, workspaceRoot } from '../env';
import type { ObjectStorage } from './storage';

/** Declara o bucket `imobiliary-dev-media`, o `MEDIA` do ambiente dev de `apps/web` e `apps/jobs`. */
const CONFIG = resolve(import.meta.dirname, '../../r2-local.wrangler.jsonc');

/** `--persist-to` → `$PIPELINE_CACHE/r2` → `<checkout principal>/pipeline/.cache/r2`. */
export function localR2Dir({
  persistTo,
  env = process.env,
  root = workspaceRoot,
}: { persistTo?: string; env?: Record<string, string | undefined>; root?: string } = {}) {
  // O pnpm troca o cwd para a pasta do pacote: caminho relativo parte de onde se chamou.
  const caller = env.INIT_CWD ?? process.cwd();
  if (persistTo) return resolve(caller, persistTo);
  if (env.PIPELINE_CACHE) return join(resolve(caller, env.PIPELINE_CACHE), 'r2');
  return join(mainRepositoryRoot(root) ?? root, 'pipeline', '.cache', 'r2');
}

interface Bucket {
  put(key: string, body: Uint8Array, options: object): Promise<unknown>;
  get(key: string): Promise<{
    arrayBuffer(): Promise<ArrayBuffer>;
    httpMetadata?: { contentType?: string };
  } | null>;
}

export async function openLocalR2(persist = localR2Dir()) {
  const platform = await getPlatformProxy<{ MEDIA: Bucket }>({
    configPath: CONFIG,
    persist: { path: join(persist, 'v3') },
    remoteBindings: false,
    envFiles: [],
  });
  const bucket = platform.env.MEDIA;
  return {
    async put(key, body, { contentType }) {
      await bucket.put(key, body, { httpMetadata: { contentType } });
    },
    async get(key: string) {
      const object = await bucket.get(key);
      if (!object) return null;
      return {
        body: new Uint8Array(await object.arrayBuffer()),
        contentType: object.httpMetadata?.contentType,
      };
    },
    close: () => platform.dispose(),
  } satisfies ObjectStorage & Record<string, unknown>;
}
