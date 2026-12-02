// Esquema Drizzle, conexão e contexto do RLS (E02). Sem APIs de Node: pode ser importado pelos Workers.
// Migrações: `@imobiliary/db/migrator`. Testes: `@imobiliary/db/testing`.
export * from './schema';
export * from './auth';
export * from './access';
export * from './location';
export * from './consent';
export * from './map-data';
export * from './usage';
export { createDatabase, type Database } from './client';
