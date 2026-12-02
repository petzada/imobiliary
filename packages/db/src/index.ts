// Esquema Drizzle e conexão (E02). Sem APIs de Node: pode ser importado pelos Workers.
// Migrações: `@imobiliary/db/migrator`. Testes: `@imobiliary/db/testing`.
export * from './schema';
export * from './auth';
export { createDatabase, type Database } from './client';
