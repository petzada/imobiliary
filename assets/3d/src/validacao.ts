// Orçamento dos marcos (PRD §9.8), conferido no GLB versionado: não precisa do Blender.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import { Box3, Color, Mesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import paleta from '../paleta.json' with { type: 'json' };
import { errosDoManifesto } from './manifesto.ts';

export const ORCAMENTO = { triangulos: 30_000, bytes: 1_000_000, materiais: 8 };

export interface Medidas {
  bytes: number;
  triangulos: number;
  chamadas: number;
  materiais: string[];
  /** Largura (X), altura (Y) e profundidade (Z), em metros do modelo. */
  dimensoes: [number, number, number];
  /** Desvio da origem: centro da caixa em X e Z e altura da base (Y mínimo). */
  origem: { x: number; z: number; base: number };
}

interface Gltf {
  extensionsRequired?: string[];
  extensionsUsed?: string[];
  buffers?: { uri?: string }[];
  images?: { uri?: string; mimeType?: string }[];
  textures?: unknown[];
  materials?: Record<string, unknown>[];
  animations?: unknown[];
  cameras?: unknown[];
}

/** Separa o JSON e o binário de um GLB 2.0. */
function abrirGlb(glb: Buffer): { json: Gltf; resto: Buffer } {
  if (glb.length < 20 || glb.toString('latin1', 0, 4) !== 'glTF' || glb.readUInt32LE(4) !== 2) {
    throw new Error('não é um GLB 2.0');
  }
  const fim = 20 + glb.readUInt32LE(12);
  return { json: JSON.parse(glb.toString('utf8', 20, fim)) as Gltf, resto: glb.subarray(fim) };
}

export function montarGlb(json: object, resto: Buffer = Buffer.alloc(0)): Buffer {
  const texto = Buffer.from(JSON.stringify(json));
  const corpo = Buffer.concat([texto, Buffer.alloc((4 - (texto.length % 4)) % 4, ' ')]);
  const cabecalho = Buffer.alloc(20);
  cabecalho.write('glTF', 0);
  cabecalho.writeUInt32LE(2, 4);
  cabecalho.writeUInt32LE(20 + corpo.length + resto.length, 8);
  cabecalho.writeUInt32LE(corpo.length, 12);
  cabecalho.write('JSON', 16);
  return Buffer.concat([cabecalho, corpo, resto]);
}

/** Decodifica o GLB como o mapa fará (three.js + Meshopt) e mede o que será desenhado. */
export async function medirGlb(glb: Buffer): Promise<Medidas> {
  const { json, resto } = abrirGlb(glb);
  // Texturas não mudam a geometria e o Node não as decodifica.
  delete json.images;
  delete json.textures;
  for (const material of json.materials ?? []) {
    const pbr = material.pbrMetallicRoughness as Record<string, unknown> | undefined;
    delete pbr?.baseColorTexture;
    delete pbr?.metallicRoughnessTexture;
    delete material.normalTexture;
    delete material.occlusionTexture;
    delete material.emissiveTexture;
  }
  json.extensionsRequired = json.extensionsRequired?.filter((e) => e !== 'KHR_texture_basisu');
  const copia = new Uint8Array(montarGlb(json, resto));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.parseAsync(copia.buffer, '');
  scene.updateMatrixWorld(true);

  let triangulos = 0;
  let chamadas = 0;
  const materiais = new Set<string>();
  scene.traverse((objeto) => {
    if (!(objeto instanceof Mesh)) return;
    const { geometry, material } = objeto as Mesh;
    const instancias = (objeto as { count?: number }).count ?? 1;
    triangulos += ((geometry.index ?? geometry.getAttribute('position')).count / 3) * instancias;
    chamadas += 1;
    for (const m of [material].flat()) materiais.add(m.name);
  });
  const caixa = new Box3().setFromObject(scene, true);
  const centro = caixa.getCenter(new Vector3());
  return {
    bytes: glb.length,
    triangulos,
    chamadas,
    materiais: [...materiais].sort(),
    dimensoes: caixa.getSize(new Vector3()).toArray(),
    origem: { x: centro.x, z: centro.z, base: caixa.min.y },
  };
}

/** Lista as violações de um GLB contra o orçamento e as convenções do README. */
export async function errosDoGlb(glb: Buffer): Promise<{ erros: string[]; medidas?: Medidas }> {
  const erros: string[] = [];
  const exigir = (ok: boolean, erro: string) => void (ok || erros.push(erro));
  try {
    const { json } = abrirGlb(glb);
    exigir(glb.length <= ORCAMENTO.bytes, `${glb.length} bytes (máximo ${ORCAMENTO.bytes})`);
    exigir(
      json.extensionsRequired?.some((e) => e.endsWith('_meshopt_compression')) ?? false,
      'sem compressão Meshopt (passe pelo gltfpack)',
    );
    exigir(
      (json.images ?? []).every((i) => i.mimeType === 'image/ktx2'),
      'textura que não é KTX2',
    );
    exigir(
      [...(json.buffers ?? []), ...(json.images ?? [])].every((r) => r.uri === undefined),
      'referência a arquivo externo',
    );
    exigir(
      !json.animations && !json.cameras && !json.extensionsUsed?.includes('KHR_lights_punctual'),
      'animação, câmera ou luz dentro do GLB',
    );
    for (const material of json.materials ?? []) {
      const nome = typeof material.name === 'string' ? material.name : '';
      const cor = (paleta as Record<string, { cor: string }>)[nome]?.cor;
      if (!cor) {
        erros.push(`material "${nome}" fora da paleta.json`);
        continue;
      }
      const pbr = material.pbrMetallicRoughness as { baseColorFactor?: number[] } | undefined;
      const [r = 1, g = 1, b = 1] = pbr?.baseColorFactor ?? [];
      const alvo = new Color(cor);
      const desvio = Math.max(Math.abs(r - alvo.r), Math.abs(g - alvo.g), Math.abs(b - alvo.b));
      exigir(desvio < 0.01, `material "${nome}" com cor diferente da paleta.json (${cor})`);
    }

    const medidas = await medirGlb(glb);
    const { triangulos, chamadas, dimensoes } = medidas;
    exigir(
      triangulos <= ORCAMENTO.triangulos,
      `${triangulos} triângulos (máximo ${ORCAMENTO.triangulos})`,
    );
    exigir(
      chamadas <= ORCAMENTO.materiais,
      `${chamadas} draw calls (máximo ${ORCAMENTO.materiais})`,
    );
    const maior = Math.max(...dimensoes);
    exigir(dimensoes[1] >= 2 && maior <= 600, `dimensões fora de metros: ${dimensoes.join(' × ')}`);
    const { x, z, base } = medidas.origem;
    exigir(
      Math.abs(base) <= 0.05 && Math.abs(x) <= 0.5 && Math.abs(z) <= 0.5,
      `origem fora do centro da base: centro X ${x.toFixed(2)}, Z ${z.toFixed(2)}, base Y ${base.toFixed(2)}`,
    );
    return { erros, medidas };
  } catch (erro) {
    return { erros: [...erros, `GLB inválido: ${(erro as Error).message}`] };
  }
}

/** O repositório é público: .blend e PNG não podem levar a pasta pessoal de quem os gerou. */
export function temCaminhoPessoal(arquivo: Buffer): boolean {
  const zstd = arquivo.length > 4 && arquivo.readUInt32LE(0) === 0xfd2fb528;
  const texto = (zstd ? zstdDecompressSync(arquivo) : arquivo).toString('latin1');
  return /[a-z]:\\users\\|\/(users|home)\/[\w.-]+\//i.test(texto);
}

export interface Resultado {
  marco: string;
  erros: string[];
  medidas?: Medidas;
}

/** Valida tudo o que há em `marcos/<municipio>/`: manifesto, fonte .blend, GLB e renders. */
export async function validarMarcos(raiz: string): Promise<Resultado[]> {
  const resultados: Resultado[] = [];
  const vistos = new Set<string>();
  for (const pasta of readdirSync(raiz, { withFileTypes: true })) {
    if (!pasta.isDirectory()) continue;
    const dir = join(raiz, pasta.name);
    const arquivos = readdirSync(dir);
    const ids = new Set(
      arquivos.filter((a) => /\.(json|glb|blend)$/.test(a)).map((a) => a.replace(/\.\w+$/, '')),
    );
    for (const id of [...ids].sort()) {
      const erros: string[] = [];
      let medidas: Medidas | undefined;
      if (vistos.has(id)) erros.push(`id "${id}" repetido em outro município`);
      vistos.add(id);
      for (const extensao of ['json', 'blend', 'glb']) {
        if (!arquivos.includes(`${id}.${extensao}`)) erros.push(`falta ${id}.${extensao}`);
      }
      if (arquivos.includes(`${id}.json`)) {
        const dado: unknown = JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8'));
        erros.push(...errosDoManifesto(dado, pasta.name, id));
      }
      if (arquivos.includes(`${id}.glb`)) {
        const glb = await errosDoGlb(readFileSync(join(dir, `${id}.glb`)));
        erros.push(...glb.erros);
        medidas = glb.medidas;
      }
      const dirRenders = join(dir, 'renders');
      const renders = (existsSync(dirRenders) ? readdirSync(dirRenders) : []).filter((r) =>
        r.startsWith(`${id}-`),
      );
      if (!renders.length) erros.push('sem render PNG em renders/');
      const binarios = renders.map((r) => join('renders', r));
      if (arquivos.includes(`${id}.blend`)) binarios.push(`${id}.blend`);
      for (const binario of binarios) {
        if (temCaminhoPessoal(readFileSync(join(dir, binario)))) {
          erros.push(`${binario} contém caminho pessoal (regrave com "gerar")`);
        }
      }
      resultados.push({ marco: `${pasta.name}/${id}`, erros, medidas });
    }
  }
  return resultados;
}

export function relatorio(resultados: Resultado[]): string {
  return resultados
    .map(({ marco, erros, medidas: m }) => {
      const resumo = m
        ? `${m.triangulos} triângulos, ${(m.bytes / 1000).toFixed(1)} KB, ${m.chamadas} draw calls, ${m.dimensoes.map((d) => d.toFixed(1)).join(' × ')} m`
        : 'sem medidas';
      return [
        `${erros.length ? 'FALHOU' : 'ok'}  ${marco}: ${resumo}`,
        ...erros.map((e) => `  - ${e}`),
      ].join('\n');
    })
    .join('\n');
}
