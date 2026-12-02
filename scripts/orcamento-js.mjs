#!/usr/bin/env node
// JS inicial da vitrine em bytes gzip (PRD §9.7 e §9.9 item 4), medido no build do `apps/web`.
// Roda no `pnpm verify`, depois do build: acusa em segundos o estouro que o Lighthouse do
// `verify:full` só veria mais tarde. Mede o que o SSR manda baixar (entrada e pré-carregamentos
// do manifesto do Start, com os imports estáticos); `import()` disparado ao abrir a página é com
// o Lighthouse.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { lerRotas } from '../tests/full/rotas.mjs';
import { orcamentos } from '../tests/lighthouse/orcamentos.mjs';

const DIST = fileURLToPath(new URL('../apps/web/dist', import.meta.url));
/** O Lighthouse conta o que trafega: cada arquivo leva junto os cabeçalhos da resposta. */
export const CABECALHOS_POR_ARQUIVO = 400;

const IMPORT_ESTATICO = /(?:\bfrom|\bimport)\s*["'](\.{1,2}\/[^"']+\.js)["']/g;
const IMPORT_QUALQUER = /(?:\bfrom|\bimport\s*\(?)\s*["'](\.{1,2}\/[^"']+\.js)["']/g;
const MANIFESTO = /_tanstack-start-manifest_v-[^/]*\.js$/;

/** O manifesto que o Worker importa (sobras de builds anteriores na pasta não contam). */
async function lerManifesto(dist) {
  const fila = ['server/index.js'];
  const vistos = new Set(fila);
  for (const arquivo of fila) {
    if (!existsSync(join(dist, arquivo)))
      throw new Error(
        `Build ausente (${arquivo}): rode \`pnpm turbo run build --filter=@imobiliary/web\`.`,
      );
    if (MANIFESTO.test(arquivo)) {
      const modulo = await import(pathToFileURL(join(dist, arquivo)).href);
      return modulo.tsrStartManifest().routes;
    }
    for (const [, alvo] of readFileSync(join(dist, arquivo), 'utf8').matchAll(IMPORT_QUALQUER)) {
      const proximo = posix.join(posix.dirname(arquivo), alvo);
      if (!vistos.has(proximo) && existsSync(join(dist, proximo)))
        (vistos.add(proximo), fila.push(proximo));
    }
  }
  throw new Error('Manifesto do TanStack Start não encontrado no build do servidor.');
}

/** `/(vitrine)/imovel/$id` → `/imovel/$id`: grupos não entram no caminho. */
const caminhoDaRota = (id) =>
  `/${id
    .split('/')
    .filter((p) => p && !/^\(.*\)$/.test(p))
    .join('/')}`;

function rotaDoCaminho(rotas, caminho) {
  const partes = (c) => c.split('/').filter(Boolean);
  const pedido = partes(caminho);
  const casa = (id) => {
    const rota = partes(caminhoDaRota(id));
    return (
      rota.length === pedido.length && rota.every((p, i) => p.includes('$') || p === pedido[i])
    );
  };
  const dinamicas = (id) => partes(id).filter((p) => p.includes('$')).length;
  return Object.keys(rotas)
    .filter((id) => id !== '__root__' && !rotas[id].children && casa(id))
    .sort((a, b) => dinamicas(a) - dinamicas(b))[0];
}

/** Arquivos que o navegador baixa ao abrir a rota: da raiz até ela, com os imports estáticos. */
function arquivosDaRota(dist, rotas, id) {
  const cadeia = [id];
  for (let atual = id; atual !== '__root__';) {
    atual = Object.keys(rotas).find((pai) => rotas[pai].children?.includes(atual)) ?? '__root__';
    cadeia.unshift(atual);
  }
  const fila = cadeia.flatMap((r) => [
    ...(rotas[r]?.preloads ?? []),
    ...(rotas[r]?.scripts ?? []).map((s) => s.attrs?.src).filter(Boolean),
  ]);
  const arquivos = new Set(fila.map((a) => a.replace(/^\//, '')));
  for (const arquivo of arquivos) {
    const codigo = readFileSync(join(dist, 'client', arquivo), 'utf8');
    for (const [, alvo] of codigo.matchAll(IMPORT_ESTATICO))
      arquivos.add(posix.join(posix.dirname(arquivo), alvo));
  }
  return [...arquivos];
}

const teto = (tipo) => orcamentos(tipo, 'desktop')['resource-summary:script:size'][1];

/**
 * Mede as rotas `vitrine` e `ficha` de `tests/rotas` e toda rota do grupo `(vitrine)`,
 * registrada ou não.
 */
export async function medir({ dist = DIST, registradas = lerRotas() } = {}) {
  const rotas = await lerManifesto(dist);
  const alvos = new Map();
  for (const { caminho, tipo } of registradas) {
    if (tipo !== 'vitrine' && tipo !== 'ficha') continue;
    const id = rotaDoCaminho(rotas, caminho);
    if (!id) throw new Error(`Rota ${caminho} de tests/rotas não está no build.`);
    alvos.set(id, tipo);
  }
  for (const id of Object.keys(rotas))
    if (id.startsWith('/(vitrine)/') && !rotas[id].children && !alvos.has(id))
      alvos.set(id, 'vitrine');
  if (!alvos.size) throw new Error('Nenhuma rota da vitrine para medir.');

  return [...alvos].map(([id, tipo]) => {
    const arquivos = arquivosDaRota(dist, rotas, id)
      .map((nome) => ({
        nome,
        bytes: gzipSync(readFileSync(join(dist, 'client', nome))).length + CABECALHOS_POR_ARQUIVO,
      }))
      .sort((a, b) => b.bytes - a.bytes);
    const bytes = arquivos.reduce((soma, a) => soma + a.bytes, 0);
    return { id, bytes, teto: teto(tipo).maxNumericValue, arquivos };
  });
}

const kb = (bytes) => `${(bytes / 1000).toFixed(1)} KB`;

/** Devolve o código de saída. */
export async function checar(opcoes) {
  let estourou = false;
  for (const { id, bytes, teto: limite, arquivos } of await medir(opcoes)) {
    const passou = bytes <= limite;
    estourou ||= !passou;
    console.log(
      `JS inicial ${caminhoDaRota(id)}: ${kb(bytes)} gzip de ${kb(limite)}` +
        (passou ? ` (folga ${kb(limite - bytes)})` : ` — ESTOUROU em ${kb(bytes - limite)}`),
    );
    if (!passou) for (const a of arquivos) console.log(`  ${kb(a.bytes).padStart(9)}  ${a.nome}`);
  }
  if (estourou)
    console.log(
      'Na vitrine, só tipos de `@imobiliary/shared/contracts` (o valor traz o zod, ~30 KB); ' +
        'o que não aparece ao abrir a página vai por `import()`.',
    );
  return estourou ? 1 : 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await checar().catch((erro) => {
    console.error(`orcamento-js: ${erro.message}`);
    return 1;
  });
}
