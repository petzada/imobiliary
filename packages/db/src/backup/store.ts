// Onde os backups ficam. Hoje, o R2 local (`./local-store`); nos testes, a memória. O R2 remoto
// (API S3, fora do Worker) entra implementando a mesma interface no primeiro deploy.
export interface BackupStore {
  put(key: string, body: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
  /** Todas as chaves com o prefixo. */
  keys(prefix: string): Promise<string[]>;
  delete(keys: string[]): Promise<void>;
  close(): Promise<void>;
}

export class MemoryBackupStore implements BackupStore {
  readonly objects = new Map<string, Uint8Array>();

  put(key: string, body: Uint8Array) {
    this.objects.set(key, body);
    return Promise.resolve();
  }

  get(key: string) {
    return Promise.resolve(this.objects.get(key) ?? null);
  }

  keys(prefix: string) {
    return Promise.resolve([...this.objects.keys()].filter((key) => key.startsWith(prefix)).sort());
  }

  delete(keys: string[]) {
    for (const key of keys) this.objects.delete(key);
    return Promise.resolve();
  }

  close() {
    return Promise.resolve();
  }
}
