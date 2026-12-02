import { defineConfig } from 'drizzle-kit';

// Só geração de SQL. A aplicação das migrações é do `src/migrator.ts` (com `down`).
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema/index.ts',
  out: './migrations',
});
