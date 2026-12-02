// Filtros da vitrine e sua forma na URL (RF-20). Sem APIs de DOM: serve a navegador e Worker.
import { z } from 'zod';

import { ListingType, Purpose } from './listing';
import { text } from './primitives';

export const SortOrder = z.enum(['relevancia', 'preco_asc', 'preco_desc', 'area_asc', 'area_desc']);
export type SortOrder = z.infer<typeof SortOrder>;

const LIST_MAX = 50;
const minimum = (max: number) => z.int().min(1).max(max).optional();
const priceBound = z.int().min(0).max(1e12).optional();

/** Filtro ausente = sem restrição. `ordem` ausente = relevância. */
export const Filters = z.strictObject({
  finalidade: Purpose.optional(),
  tipos: z.array(ListingType).max(LIST_MAX).optional(),
  cidade: text(80).optional(),
  bairros: z.array(text(80)).max(LIST_MAX).optional(),
  precoMin: priceBound,
  precoMax: priceBound,
  quartosMin: minimum(20),
  vagasMin: minimum(20),
  areaMin: minimum(1e6),
  ordem: SortOrder.optional(),
});
export type Filters = z.infer<typeof Filters>;

/** Nome de cada filtro na URL, na ordem canônica. Listas repetem o parâmetro. */
const PARAMS = {
  finalidade: 'finalidade',
  tipos: 'tipo',
  cidade: 'cidade',
  bairros: 'bairro',
  precoMin: 'preco_min',
  precoMax: 'preco_max',
  quartosMin: 'quartos',
  vagasMin: 'vagas',
  areaMin: 'area',
  ordem: 'ordem',
} as const satisfies Record<keyof Filters, string>;

const LISTS = new Set<string>(['tipos', 'bairros']);
const NUMBERS = new Set<string>(['precoMin', 'precoMax', 'quartosMin', 'vagasMin', 'areaMin']);

/** Query string, `URLSearchParams` (ou outro iterável de pares) ou objeto de busca do roteador. */
export type FiltersInput =
  string | Iterable<readonly [string, string]> | Readonly<Record<string, unknown>>;

function decode(part: string): string {
  try {
    return decodeURIComponent(part.replaceAll('+', ' '));
  } catch {
    return '';
  }
}

function toEntries(input: FiltersInput): (readonly [string, string])[] {
  if (typeof input === 'string') {
    return input
      .replace(/^\?/, '')
      .split('&')
      .map((pair) => {
        const [key = '', ...value] = pair.split('=');
        return [decode(key), decode(value.join('='))] as const;
      });
  }
  if (Symbol.iterator in input) return [...input];
  return Object.entries(input).flatMap(([key, value]) =>
    [value]
      .flat()
      .filter((item) => typeof item === 'string' || typeof item === 'number')
      .map((item) => [key, String(item)] as const),
  );
}

function tidy(filters: Filters): Filters {
  const result: Filters = { ...filters };
  if (result.tipos) result.tipos = [...new Set(result.tipos)].sort();
  if (result.bairros) result.bairros = [...new Set(result.bairros)].sort();
  const { precoMin, precoMax } = result;
  if (precoMin !== undefined && precoMax !== undefined && precoMin > precoMax) {
    result.precoMin = precoMax;
    result.precoMax = precoMin;
  }
  if (result.ordem === 'relevancia') delete result.ordem;
  return result;
}

/** Lê filtros de uma URL. Nunca falha: parâmetro desconhecido ou inválido é descartado. */
export function parseFilters(input: FiltersInput): Filters {
  const entries = toEntries(input);
  const result: Record<string, unknown> = {};
  for (const [field, param] of Object.entries(PARAMS) as [keyof Filters, string][]) {
    const schema = Filters.shape[field];
    const values = entries.filter(([key]) => key === param).map(([, value]) => value);
    if (LISTS.has(field)) {
      const items = values.flatMap((value) => {
        const parsed = schema.safeParse([value]);
        return parsed.success ? (parsed.data as string[]) : [];
      });
      if (items.length) result[field] = items.slice(0, LIST_MAX);
      continue;
    }
    const raw = values[0];
    if (raw === undefined || (NUMBERS.has(field) && !/^\d+$/.test(raw))) continue;
    const parsed = schema.safeParse(NUMBERS.has(field) ? Number(raw) : raw);
    if (parsed.success) result[field] = parsed.data;
  }
  return tidy(result);
}

/** Pares em ordem canônica: o mesmo filtro gera sempre a mesma URL (e chave de cache). */
export function filtersToEntries(filters: Filters): [string, string][] {
  const clean = tidy(filters);
  return (Object.entries(PARAMS) as [keyof Filters, string][]).flatMap(([field, param]) =>
    [clean[field] ?? []].flat().map((value): [string, string] => [param, String(value)]),
  );
}

/** Query string sem o `?`. */
export const serializeFilters = (filters: Filters): string =>
  filtersToEntries(filters)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');
