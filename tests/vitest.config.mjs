import { defineConfig, mergeConfig } from 'vitest/config';
import shared from '../vitest.shared.ts';

// `*.test.*` roda no `pnpm verify` (inclusive as checagens legais da E18-05, em `legal/`);
// `*.spec.ts` é do Playwright e precisa do app no ar.
export default mergeConfig(shared, defineConfig({ test: { include: ['**/*.test.{mjs,ts}'] } }));
