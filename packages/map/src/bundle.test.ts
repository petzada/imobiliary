// Importar `@imobiliary/map` numa tela não pode levar o MapLibre nem o zod no pacote inicial
// (PRD §9.7: ≤ 120 KB gzip sem o mapa). Prova no build de produção, não no texto dos imports.
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build, type Rolldown } from 'vite';
import { expect, it } from 'vitest';

const ENTRY = fileURLToPath(new URL('./index.ts', import.meta.url));
/** Casca do `<MapView>` e utilitários de cobertura. */
const BUDGET_BYTES = 4000;

it('o pacote inicial leva só a casca; MapLibre e pmtiles vêm sob demanda', async () => {
  const result = (await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      modulePreload: false,
      rollupOptions: {
        input: ENTRY,
        external: [/^react(-dom)?(\/|$)/],
        preserveEntrySignatures: 'exports-only',
      },
    },
  })) as Rolldown.RolldownOutput;
  const chunks = result.output.filter((item) => item.type === 'chunk');
  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const initial = new Set(chunks.filter((chunk) => chunk.isEntry).map((chunk) => chunk.fileName));
  // Os externos (React) aparecem em `imports` sem virar arquivo.
  for (const name of initial) {
    for (const next of byName.get(name)?.imports ?? []) if (byName.has(next)) initial.add(next);
  }

  const modules = [...initial].flatMap((name) => byName.get(name)?.moduleIds ?? []);
  expect(modules.filter((id) => /node_modules[\\/].*(maplibre-gl|pmtiles|zod)/.test(id))).toEqual(
    [],
  );
  const bytes = [...initial].reduce(
    (sum, name) => sum + gzipSync(byName.get(name)?.code ?? '').length,
    0,
  );
  expect(bytes).toBeLessThan(BUDGET_BYTES);
  expect(chunks.some((chunk) => chunk.moduleIds.some((id) => id.includes('maplibre-gl')))).toBe(
    true,
  );
}, 120_000);
