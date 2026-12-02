// `globalSetup` do Vitest: um banco temporário já migrado por execução, apagado ao final.
// Sem `DATABASE_URL`, a execução falha aqui (nunca pula testes).
import type { TestProject } from 'vitest/node';
import { createTestDatabase } from './database';

declare module 'vitest' {
  interface ProvidedContext {
    testDatabaseUrl: string;
  }
}

export default async function setup(project: TestProject) {
  const database = await createTestDatabase();
  project.provide('testDatabaseUrl', database.url);
  return () => database.drop();
}
