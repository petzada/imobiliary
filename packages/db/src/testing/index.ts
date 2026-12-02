// Utilitários de teste de integração para todos os pacotes e apps (ver docs/db.md).
import { inject } from 'vitest';
import type { Database } from '../client';
import { openTestDatabase, type TestDatabaseHandle } from './database';
import type {} from './global-setup'; // tipa o `inject('testDatabaseUrl')`

export { connectAs, createTestDatabase, openTestDatabase } from './database';
export type { TestDatabase, TestDatabaseHandle } from './database';
export { testDatabaseUrl } from './url';

/** Abre o banco criado pelo `globalSetup`. Chame `close()` no `afterAll`. */
export function connectTestDatabase(): TestDatabaseHandle {
  const url = inject('testDatabaseUrl');
  if (!url) {
    throw new Error("Configure globalSetup: ['@imobiliary/db/testing/global-setup'] no Vitest.");
  }
  return openTestDatabase(url);
}

export type TestTransaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/**
 * Roda `run` numa transação sempre desfeita: os testes não se contaminam. Um
 * `tx.transaction` lá dentro vira savepoint e não confirma nada.
 */
export async function withRollback<T>(db: Database, run: (tx: TestTransaction) => Promise<T>) {
  const undo = new Error('desfaz a transação de teste');
  const results: T[] = [];
  try {
    await db.transaction(async (tx) => {
      results.push(await run(tx));
      throw undo;
    });
  } catch (error) {
    if (error !== undo) throw error;
  }
  return results[0] as T;
}
