// Onde o seed grava arquivos. Hoje, o R2 local (`./local-r2`); nos testes, a memória. Um R2
// remoto entra implementando a mesma interface.
export interface ObjectStorage {
  /** Grava ou substitui o objeto. */
  put(key: string, body: Uint8Array, options: { contentType: string }): Promise<void>;
  close(): Promise<void>;
}

export class MemoryStorage implements ObjectStorage {
  readonly objects = new Map<string, { body: Uint8Array; contentType: string }>();

  put(key: string, body: Uint8Array, { contentType }: { contentType: string }) {
    this.objects.set(key, { body, contentType });
    return Promise.resolve();
  }

  close() {
    return Promise.resolve();
  }
}
