import { defineConfig, mergeConfig } from 'vitest/config';
import shared from '../../vitest.shared';

// Testes de componente (*.test.tsx) pedem jsdom com `// @vitest-environment jsdom` no topo.
export default mergeConfig(
  shared,
  defineConfig({
    test: { setupFiles: ['./src/test/setup.ts'] },
  }),
);
