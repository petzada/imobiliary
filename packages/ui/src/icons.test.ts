// O orçamento de JS da vitrine (PRD §9.7) depende de cada tela levar só os ícones que usa.
import { resolve } from 'node:path';
import { build, type Rollup } from 'vite';
import { describe, expect, it } from 'vitest';

const INDEX = resolve(import.meta.dirname, 'index.ts').replaceAll('\\', '/');

/** Empacota o que `nomes` puxa de `@imobiliary/ui` e devolve os ícones do Lucide que entraram. */
async function iconesNoPacote(nomes: string): Promise<string[]> {
  const saida = (await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [
      {
        name: 'entrada',
        resolveId: (id) => (id === 'entrada' ? '\0entrada' : undefined),
        load: (id) => (id === '\0entrada' ? `export { ${nomes} } from '${INDEX}';` : undefined),
      },
    ],
    build: {
      write: false,
      rollupOptions: {
        input: 'entrada',
        external: [/^react($|\/|-dom)/, 'radix-ui'],
        preserveEntrySignatures: 'strict',
      },
    },
  })) as Rollup.RollupOutput;
  return saida.output
    .flatMap((parte) => (parte.type === 'chunk' ? Object.entries(parte.modules) : []))
    .filter(([id, modulo]) => id.includes('/lucide-react/') && modulo.renderedLength > 0)
    .map(([id]) => /\/icons\/([a-z0-9-]+)\./.exec(id)?.[1])
    .filter((nome) => nome !== undefined)
    .sort();
}

describe('ícones um a um', () => {
  it('Icon com um ícone leva só ele', async () => {
    expect(await iconesNoPacote('Icon, shareIcon')).toEqual(['share-2']);
  }, 60_000);

  it('uma superfície ou um estado leva só os ícones que desenha', async () => {
    expect(await iconesNoPacote('EmptyState')).toEqual(['search-x']);
    // O `x` do cabeçalho de `surfaces` fica de fora: o carrossel só usa o `IconButton`.
    expect(await iconesNoPacote('Carousel')).toEqual(['chevron-left', 'chevron-right']);
  }, 60_000);
});
