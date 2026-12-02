import { defineConfig } from 'vitest/config';

// Ponta a ponta no navegador, sobre o Worker já construído (`pnpm turbo build`) e um banco
// temporário. Capturas: `CAPTURAS=<pasta> pnpm --filter @imobiliary/web test:e2e`.
export default defineConfig({
  test: {
    include: ['test/e2e/**/*.e2e.ts'],
    testTimeout: 180_000,
    hookTimeout: 300_000,
    fileParallelism: false,
  },
});
