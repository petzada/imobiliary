import { defineConfig } from 'vitest/config';

// Testes de componente (*.test.tsx) pedem jsdom com `// @vitest-environment jsdom` no topo.
export default defineConfig({
  test: { setupFiles: ['./src/test/setup.ts'] },
});
