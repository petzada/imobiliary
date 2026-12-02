import { defineConfig, mergeConfig } from 'vitest/config';
import shared from './vitest.shared.ts';

// Testes da raiz.
export default mergeConfig(shared, defineConfig({ test: { include: ['scripts/**/*.test.mjs'] } }));
