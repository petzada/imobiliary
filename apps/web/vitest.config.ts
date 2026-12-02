import { defineConfig, mergeConfig } from 'vitest/config';
import shared from '../../vitest.shared';

// Separado do vite.config.ts: os testes sobem o Worker já construído, sem plugins.
export default mergeConfig(
  shared,
  defineConfig({
    test: { include: ['test/**/*.test.ts', 'src/**/*.test.{ts,tsx}'] },
  }),
);
