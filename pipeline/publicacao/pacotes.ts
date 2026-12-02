// O que os passos anteriores do pipeline deixaram no cache.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CountryBase, MapPackage } from './publicar';

export const IBGE_ATTRIBUTION = 'Limites municipais: IBGE';

interface VectorReport {
  nome: string;
  uf: string;
  bbox: MapPackage['bbox'];
  atribuicoes: string[];
  arquivos: Partial<Record<'base' | 'predios' | 'arvores', { nome: string; dadosOsm?: string }>>;
}

function read<T>(path: string, step: string): T {
  if (!existsSync(path)) throw new Error(`Falta ${path}; rode antes: ${step}`);
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/** A base do Brasil que `vetor/brasil.sh` deixou no cache (E04-08). */
export function readBase(cache: string): CountryBase {
  const report = read<{ nome: string; dadosOsm: string; atribuicoes: string[] }>(
    join(cache, 'vetor', 'brasil-base.json'),
    'pipeline/vetor/brasil.sh',
  );
  const arquivo = join(cache, 'vetor', report.nome);
  if (!existsSync(arquivo)) throw new Error(`Falta ${arquivo}.`);
  return { arquivo, mes: report.dadosOsm.slice(0, 7), atribuicoes: report.atribuicoes };
}

export function readPackage(cache: string, code: string): MapPackage {
  if (!/^\d{7}$/.test(code)) throw new Error(`Código IBGE inválido: ${code}`);
  const vector = read<VectorReport>(
    join(cache, 'vetor', `${code}-vetor.json`),
    `pipeline/vetor/build.sh ${code}`,
  );
  const relief = read<{ atribuicoes: string[] }>(
    join(cache, 'relevo', `${code}-dem.json`),
    `pipeline/relevo/build.sh ${code}`,
  );
  const file = (path: string) => {
    if (!existsSync(path)) throw new Error(`Falta ${path}.`);
    return path;
  };
  const own = (kind: 'base' | 'predios' | 'arvores') => {
    const entry = vector.arquivos[kind];
    return entry ? file(join(cache, 'vetor', entry.nome)) : null;
  };
  const base = own('base');
  const buildings = own('predios');
  const osm = vector.arquivos.base?.dadosOsm;
  if (!base || !buildings || !osm) {
    throw new Error(`${code}: faltam a base ou os prédios; rode pipeline/vetor/build.sh ${code}`);
  }
  return {
    codigoIbge: code,
    nome: vector.nome,
    uf: vector.uf,
    bbox: vector.bbox,
    mes: osm.slice(0, 7),
    arquivos: {
      base,
      predios: buildings,
      dem: file(join(cache, 'relevo', `${code}-dem.pmtiles`)),
      arvores: own('arvores'),
    },
    atribuicoes: [...new Set([...vector.atribuicoes, ...relief.atribuicoes, IBGE_ATTRIBUTION])],
  };
}
