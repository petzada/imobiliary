import { defineConfig } from 'vitest/config';

// Testes da raiz. Os pacotes usam o Vitest sem configuração própria.
export default defineConfig({
  test: { include: ['scripts/**/*.test.mjs'] },
});
