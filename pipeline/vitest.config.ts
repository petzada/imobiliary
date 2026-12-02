import { defineConfig, mergeConfig } from 'vitest/config';
import shared from '../vitest.shared.ts';

export default mergeConfig(
  shared,
  defineConfig({
    test: {
      include: ['publicacao/**/*.test.ts', '*.test.mjs'],
      globalSetup: ['@imobiliary/db/testing/global-setup'],
      // R2 local, wrangler dev e Neon remoto.
      testTimeout: 90_000,
      hookTimeout: 180_000,
    },
  }),
);
