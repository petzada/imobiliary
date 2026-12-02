// Base do Vitest do monorepo: o `vitest.config.*` de cada workspace parte daqui. O Vitest não
// procura configuração nas pastas de cima, então pacote novo precisa do seu arquivo
// (`export { default } from '../../vitest.shared.ts';` em `vitest.config.mjs`);
// `scripts/workspace.test.mjs` cobra.
import { defineConfig } from 'vitest/config';

// Com a máquina dividida entre várias worktrees, os 5 s padrão estouram sem haver defeito.
export default defineConfig({
  test: { testTimeout: 30_000, hookTimeout: 30_000 },
});
