import { defineConfig, mergeConfig } from 'vitest/config';
import shared from '../../vitest.shared.ts';

// Os consumidores que gravam no banco são testados num banco temporário (docs/db.md).
export default mergeConfig(
  shared,
  defineConfig({
    test: {
      globalSetup: ['@imobiliary/db/testing/global-setup'],
      testTimeout: 60_000,
      hookTimeout: 120_000,
    },
  }),
);
