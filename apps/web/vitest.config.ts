import { defineConfig } from 'vitest/config';

// Separado do vite.config.ts: os testes sobem o Worker já construído, sem plugins.
export default defineConfig({
  test: { include: ['test/**/*.test.ts', 'src/**/*.test.{ts,tsx}'] },
});
