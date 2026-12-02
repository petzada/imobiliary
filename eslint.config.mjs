import js from '@eslint/js';
import prettier from 'eslint-config-prettier/flat';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Configuração única do monorepo: os pacotes rodam `eslint .` e herdam este arquivo.
export default defineConfig(
  globalIgnores([
    '.claude/**',
    'prototype/**',
    '**/dist/**',
    '**/.turbo/**',
    '**/.wrangler/**',
    '**/coverage/**',
    // Em `src`, `coverage` é domínio de código (cobertura do mapa), não relatório.
    '!**/src/**/coverage/**',
    '**/playwright-report/**',
    '**/test-results/**',
    'tests/resultados/**',
    '**/.lighthouseci/**',
    '**/*.gen.ts',
    '**/worker-configuration.d.ts',
    'pipeline/.venv/**',
    'pipeline/.cache/**',
  ]),
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx,mts,cts}'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: { globals: globals.node },
  },
  prettier,
);
