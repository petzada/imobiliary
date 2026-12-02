// Onde o mapa é publicado. Aqui, o R2 local do Worker de tiles (ADR 0002); a publicação na nuvem
// (E04-09) entra como outra implementação desta interface.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open, readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { getPlatformProxy } from 'wrangler';

export interface ObjectInfo {
  key: string;
  size: number;
  uploaded: Date;
  sha256?: string;
}

export interface MapStore {
  head(key: string): Promise<ObjectInfo | null>;
  list(prefix?: string): Promise<ObjectInfo[]>;
  upload(key: string, path: string, sha256: string): Promise<void>;
  read(key: string): Promise<{ text: string; etag: string } | null>;
  /**
   * Grava um objeto pequeno de uma vez só (a troca é atômica). Com `expected`, só grava se o objeto
   * ainda for aquele (`null` = ainda não existe) e devolve `false` se outro tiver passado na frente.
   */
  write(key: string, text: string, expected?: { etag: string | null }): Promise<boolean>;
  remove(keys: string[]): Promise<void>;
  close(): Promise<void>;
}

export async function sha256File(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

interface R2Object {
  key: string;
  size: number;
  uploaded: Date;
  etag: string;
  customMetadata?: Record<string, string>;
}
interface Bucket {
  head(key: string): Promise<R2Object | null>;
  get(key: string): Promise<(R2Object & { text(): Promise<string> }) | null>;
  put(key: string, value: Uint8Array | string, options?: object): Promise<R2Object | null>;
  list(options: object): Promise<{ objects: R2Object[]; truncated: boolean; cursor?: string }>;
  delete(keys: string[]): Promise<void>;
  createMultipartUpload(
    key: string,
    options: object,
  ): Promise<{
    uploadPart(part: number, value: Uint8Array): Promise<unknown>;
    complete(parts: unknown[]): Promise<unknown>;
  }>;
}

// Acima disto o envio é em partes, sem carregar o arquivo inteiro na memória.
const PART_SIZE = 32 * 1024 * 1024;
const TILES_CONFIG = resolve(import.meta.dirname, '../../apps/tiles/wrangler.jsonc');

const info = (object: R2Object): ObjectInfo => ({
  key: object.key,
  size: object.size,
  uploaded: object.uploaded,
  sha256: object.customMetadata?.sha256,
});

async function uploadFile(bucket: Bucket, key: string, path: string, sha256: string) {
  const options = { customMetadata: { sha256 } };
  const { size } = await stat(path);
  if (size <= PART_SIZE) {
    await bucket.put(key, await readFile(path), options);
    return;
  }
  const file = await open(path);
  try {
    const multipart = await bucket.createMultipartUpload(key, options);
    const parts: unknown[] = [];
    for (let offset = 0; offset < size; offset += PART_SIZE) {
      const length = Math.min(PART_SIZE, size - offset);
      const { buffer } = await file.read(Buffer.alloc(length), 0, length, offset);
      parts.push(await multipart.uploadPart(parts.length + 1, buffer));
    }
    await multipart.complete(parts);
  } finally {
    await file.close();
  }
}

/** O mesmo bucket e a mesma pasta de `pnpm --filter @imobiliary/tiles dev`. Nunca toca recurso remoto. */
export async function openLocalStore(persist: string): Promise<MapStore> {
  const platform = await getPlatformProxy<{ TILES: Bucket }>({
    configPath: TILES_CONFIG,
    persist: { path: join(persist, 'v3') },
    remoteBindings: false,
    envFiles: [],
  });
  const bucket = platform.env.TILES;
  return {
    async head(key) {
      const object = await bucket.head(key);
      return object && info(object);
    },
    async list(prefix) {
      const found: ObjectInfo[] = [];
      let cursor: string | undefined;
      do {
        const page = await bucket.list({ prefix, cursor, include: ['customMetadata'] });
        found.push(...page.objects.map(info));
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor);
      return found;
    },
    upload: (key, path, sha256) => uploadFile(bucket, key, path, sha256),
    async read(key) {
      const object = await bucket.get(key);
      return object && { text: await object.text(), etag: object.etag };
    },
    async write(key, text, expected) {
      const onlyIf =
        expected && (expected.etag ? { etagMatches: expected.etag } : { etagDoesNotMatch: '*' });
      return (await bucket.put(key, text, { onlyIf })) !== null;
    },
    remove: (keys) => (keys.length ? bucket.delete(keys) : Promise.resolve()),
    close: () => platform.dispose(),
  };
}
