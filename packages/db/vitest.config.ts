import { defineConfig, mergeConfig } from 'vitest/config';
import shared from '../../vitest.shared';

export default mergeConfig(
  shared,
  defineConfig({
    test: {
      include: ['test/**/*.test.ts'],
      globalSetup: ['./src/testing/global-setup.ts'],
      // O Neon é remoto e pode estar acordando.
      testTimeout: 60_000,
      hookTimeout: 120_000,
      teardownTimeout: 60_000,
    },
  }),
);
