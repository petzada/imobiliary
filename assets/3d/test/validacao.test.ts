// Entra no `pnpm verify`: confere os GLB versionados e prova que a validação reprova o errado.
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zstdCompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { errosDoManifesto, MUNICIPIOS, rotacaoY } from '../src/manifesto.ts';
import {
  errosDoGlb,
  montarGlb,
  ORCAMENTO,
  temCaminhoPessoal,
  validarMarcos,
} from '../src/validacao.ts';

const MARCOS = join(import.meta.dirname, '..', 'marcos');
const EXEMPLO = join(MARCOS, 'santo-andre', 'estacao-prefeito-celso-daniel');
const manifesto = JSON.parse(readFileSync(`${EXEMPLO}.json`, 'utf8')) as Record<string, unknown>;

/** GLB sem compressão com `n` triângulos sobre uma caixa de 10 m, centrada ou não. */
function glbDeTeste(n: number, { material = 'concreto', desvio = 0 } = {}) {
  const posicoes = new Float32Array(n * 9);
  const cantos = [-5 + desvio, 0, -5, 5 + desvio, 0, 5, -5 + desvio, 10, 5];
  for (let i = 0; i < n; i++) posicoes.set(cantos, i * 9);
  const dados = Buffer.from(posicoes.buffer);
  const binario = Buffer.alloc(8);
  binario.writeUInt32LE(dados.length, 0);
  binario.write('BIN\0', 4);
  return montarGlb(
    {
      asset: { version: '2.0' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
      materials: [{ name: material }],
      accessors: [
        {
          bufferView: 0,
          componentType: 5126,
          count: n * 3,
          type: 'VEC3',
          min: [-5 + desvio, 0, -5],
          max: [5 + desvio, 10, 5],
        },
      ],
      bufferViews: [{ buffer: 0, byteLength: dados.length }],
      buffers: [{ byteLength: dados.length }],
    },
    Buffer.concat([binario, dados]),
  );
}

describe('marcos versionados', () => {
  it('cumprem orçamento, convenções e manifesto', async () => {
    const resultados = await validarMarcos(MARCOS);
    expect(resultados.map((r) => r.marco)).toContain('santo-andre/estacao-prefeito-celso-daniel');
    expect(resultados.filter((r) => r.erros.length)).toEqual([]);
  });

  it('são 14, 2 por município do Grande ABC (D30)', async () => {
    const pastas = (await validarMarcos(MARCOS)).map((r) => r.marco.split('/')[0]);
    expect(pastas).toHaveLength(14);
    for (const municipio of Object.keys(MUNICIPIOS)) {
      expect(pastas.filter((p) => p === municipio)).toHaveLength(2);
    }
  });
});

describe('a validação reprova', () => {
  it('triângulos e bytes acima do orçamento e falta de Meshopt', async () => {
    const { erros, medidas } = await errosDoGlb(glbDeTeste(ORCAMENTO.triangulos + 1));
    expect(medidas?.triangulos).toBe(30_001);
    expect(erros.join('\n')).toMatch(/bytes \(máximo/);
    expect(erros.join('\n')).toMatch(/30001 triângulos/);
    expect(erros.join('\n')).toMatch(/Meshopt/);
  });

  it('origem fora do centro e material fora da paleta', async () => {
    const { erros } = await errosDoGlb(glbDeTeste(1, { material: 'neon', desvio: 3 }));
    expect(erros.join('\n')).toMatch(/origem fora do centro da base: centro X 3.00/);
    expect(erros.join('\n')).toMatch(/material "neon" fora da paleta/);
  });

  it('caminho da pasta pessoal em .blend ou PNG', () => {
    expect(temCaminhoPessoal(Buffer.from(String.raw`File=C:\Users\fulano\marco.blend`))).toBe(true);
    expect(temCaminhoPessoal(zstdCompressSync('/home/fulano/marco.blend'))).toBe(true);
    expect(temCaminhoPessoal(Buffer.from(String.raw`C:\Program Files\Blender`))).toBe(false);
  });

  it('arquivo que não é GLB', async () => {
    const { erros } = await errosDoGlb(Buffer.from('glTF?'));
    expect(erros.join()).toMatch(/GLB inválido/);
  });

  it('manifesto incompleto ou fora do Grande ABC', () => {
    expect(errosDoManifesto(manifesto, 'santo-andre', 'estacao-prefeito-celso-daniel')).toEqual([]);
    const errado = { ...manifesto, lat: -22.9, rotacao: 360, fontes: [] };
    expect(errosDoManifesto(errado, 'diadema', 'estacao-prefeito-celso-daniel')).toHaveLength(4);
  });

  it('modelo sem a fonte .blend', async () => {
    const raiz = mkdtempSync(join(tmpdir(), 'marcos-'));
    try {
      cpSync(join(MARCOS, 'santo-andre'), join(raiz, 'santo-andre'), {
        recursive: true,
        filter: (origem) => !origem.endsWith('.blend'),
      });
      const [resultado] = await validarMarcos(raiz);
      expect(resultado?.erros).toEqual(['falta estacao-prefeito-celso-daniel.blend']);
    } finally {
      rmSync(raiz, { recursive: true, force: true });
    }
  });
});

it('rotacaoY leva o −Z do modelo ao azimute pedido', () => {
  const y = rotacaoY(90);
  // −Z girado em torno de Y; leste é +X.
  expect(-Math.sin(y)).toBeCloseTo(1);
  expect(-Math.cos(y)).toBeCloseTo(0);
});
