import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CABECALHOS_POR_ARQUIVO, checar, medir } from './orcamento-js.mjs';

const pastas = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const pasta of pastas.splice(0)) rmSync(pasta, { recursive: true, force: true });
});

// Bytes aleatórios quase não comprimem: o tamanho gzip fica perto do pedido.
const peso = (bytes) =>
  `//${randomBytes(bytes)
    .toString('latin1')
    .replace(/[\r\n]/g, ' ')}\n`;

/** Build de mentira com o formato do TanStack Start. */
function build({ ficha = 'export const f = 1;' } = {}) {
  const dist = mkdtempSync(join(tmpdir(), 'orcamento-'));
  pastas.push(dist);
  const rotas = {
    __root__: {
      children: ['/(vitrine)', '/(painel)'],
      preloads: ['/assets/index.js'],
      scripts: [{ attrs: { src: '/assets/index.js' } }],
    },
    '/(vitrine)': { children: ['/(vitrine)/vitrine', '/(vitrine)/imovel/$id'] },
    '/(vitrine)/vitrine': { preloads: ['/assets/vitrine.js'] },
    '/(vitrine)/imovel/$id': { preloads: ['/assets/ficha.js'] },
    '/(painel)': { children: ['/(painel)/painel'] },
    '/(painel)/painel': { preloads: ['/assets/painel.js'] },
  };
  const arquivos = {
    'server/index.js': 'const m = () => import("./assets/_tanstack-start-manifest_v-a.js");',
    'server/assets/_tanstack-start-manifest_v-a.js': `export const tsrStartManifest = () => ({ routes: ${JSON.stringify(rotas)} });`,
    // Sobra de um build anterior: não é importada.
    'server/assets/_tanstack-start-manifest_v-velho.js': 'throw new Error("manifesto velho");',
    'client/assets/index.js': 'import"./comum.js";const p=()=>import("./sob-demanda.js");',
    'client/assets/comum.js': 'export const c = 1;',
    'client/assets/vitrine.js': 'import{c}from"./comum.js";',
    'client/assets/ficha.js': ficha,
    'client/assets/painel.js': peso(300_000),
    'client/assets/sob-demanda.js': peso(300_000),
  };
  for (const [nome, conteudo] of Object.entries(arquivos)) {
    mkdirSync(dirname(join(dist, nome)), { recursive: true });
    writeFileSync(join(dist, nome), conteudo, 'latin1');
  }
  return dist;
}

const registradas = [{ caminho: '/vitrine', tipo: 'vitrine' }];

describe('orçamento de JS da vitrine', () => {
  it('soma entrada, pré-carregamentos e imports estáticos; `import()` e painel ficam fora', async () => {
    const [vitrine, ficha] = await medir({ dist: build(), registradas });
    expect(vitrine.arquivos.map((a) => a.nome).sort()).toEqual([
      'assets/comum.js',
      'assets/index.js',
      'assets/vitrine.js',
    ]);
    expect(vitrine.teto).toBe(120_000);
    expect(vitrine.bytes).toBeGreaterThan(3 * CABECALHOS_POR_ARQUIVO);
    expect(vitrine.bytes).toBeLessThan(2000);
    // Rota do grupo (vitrine) que ninguém registrou também é medida.
    expect(ficha.id).toBe('/(vitrine)/imovel/$id');
  });

  it('reprova a rota que passa do teto e diz quais arquivos pesam', async () => {
    const linhas = [];
    vi.spyOn(console, 'log').mockImplementation((linha) => linhas.push(linha));
    expect(await checar({ dist: build(), registradas })).toBe(0);
    const dist = build({ ficha: peso(130_000) });
    const ficha = [{ caminho: '/imovel/abc', tipo: 'ficha' }];
    expect(await checar({ dist, registradas: ficha })).toBe(1);
    expect(linhas.join('\n')).toMatch(/imovel\/\$id: .*ESTOUROU[\s\S]*assets\/ficha\.js/);
  });

  it('falha sem build ou com rota registrada que não existe', async () => {
    await expect(medir({ dist: join(tmpdir(), 'nao-existe'), registradas })).rejects.toThrow(
      'Build ausente',
    );
    await expect(
      medir({ dist: build(), registradas: [{ caminho: '/sumiu', tipo: 'vitrine' }] }),
    ).rejects.toThrow('/sumiu');
  });
});
