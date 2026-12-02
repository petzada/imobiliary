// `globalSetup` do Vitest: um banco temporário já migrado por execução, apagado ao final.
// Sem banco de teste (ADR 0004), a execução falha aqui (nunca pula testes).
import type { TestProject } from 'vitest/node';
import { createTestDatabase } from './database';
import { testDatabaseUrl } from './url';

declare module 'vitest' {
  interface ProvidedContext {
    testDatabaseUrl: string;
  }
}

export default async function setup(project: TestProject) {
  // Os processos de teste herdam o servidor escolhido aqui.
  process.env.TEST_DATABASE_URL = await testDatabaseUrl();
  const database = await createTestDatabase();
  project.provide('testDatabaseUrl', database.url);
  return () => database.drop();
}
