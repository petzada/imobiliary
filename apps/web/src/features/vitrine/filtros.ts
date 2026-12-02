// Filtros da vitrine no navegador (RF-20): a busca da URL vira `Filters` e volta. Mesma regra do
// contrato (`parseFilters`), reescrita sem o zod, que não cabe no JS inicial da vitrine (§9.7);
// `filtros.test.ts` confere as duas lado a lado.
import type { Filters, ListingCard, ListingType, SortOrder } from '@imobiliary/shared/contracts';

/** A busca como o roteador a entrega: valores já lidos como texto, número ou lista. */
export type Busca = Readonly<Record<string, unknown>>;

export const TIPOS: readonly ListingType[] = [
  'apartamento',
  'casa',
  'sobrado',
  'terreno',
  'comercial',
];
export const ORDENS: readonly SortOrder[] = [
  'relevancia',
  'preco_asc',
  'preco_desc',
  'area_asc',
  'area_desc',
];
const LISTA_MAX = 50;

const textos = (valor: unknown): string[] =>
  [valor]
    .flat()
    .filter((item) => typeof item === 'string' || typeof item === 'number')
    .map((item) => String(item).trim())
    .filter((item) => item.length > 0 && item.length <= 80);

const lista = <T extends string>(valor: unknown, aceita?: readonly T[]): T[] | undefined => {
  const itens = textos(valor).filter((item) => !aceita || aceita.includes(item as T)) as T[];
  return itens.length ? [...new Set(itens.slice(0, LISTA_MAX))].sort() : undefined;
};

const inteiro = (valor: unknown, min: number, max: number): number | undefined => {
  const [primeiro] = [valor].flat();
  const texto = typeof primeiro === 'number' || typeof primeiro === 'string' ? `${primeiro}` : '';
  const numero = /^\d+$/.test(texto) ? Number(texto) : -1;
  return numero >= min && numero <= max ? numero : undefined;
};

const semVazios = <T extends object>(objeto: T): T =>
  Object.fromEntries(Object.entries(objeto).filter(([, valor]) => valor !== undefined)) as T;

/** Nunca falha: o que for desconhecido ou inválido é descartado. */
export function lerFiltros(busca: Busca): Filters {
  const finalidade = textos(busca.finalidade)[0];
  const ordem = textos(busca.ordem)[0] as SortOrder | undefined;
  let precoMin = inteiro(busca.preco_min, 0, 1e12);
  let precoMax = inteiro(busca.preco_max, 0, 1e12);
  if (precoMin !== undefined && precoMax !== undefined && precoMin > precoMax)
    [precoMin, precoMax] = [precoMax, precoMin];
  return semVazios({
    finalidade: finalidade === 'venda' || finalidade === 'locacao' ? finalidade : undefined,
    tipos: lista(busca.tipo, TIPOS),
    cidade: textos(busca.cidade)[0],
    bairros: lista(busca.bairro),
    precoMin,
    precoMax,
    quartosMin: inteiro(busca.quartos, 1, 20),
    vagasMin: inteiro(busca.vagas, 1, 20),
    areaMin: inteiro(busca.area, 1, 1e6),
    ordem: ordem && ordem !== 'relevancia' && ORDENS.includes(ordem) ? ordem : undefined,
  });
}

/** Os nomes da URL são os do contrato; lista de um item só vai como texto simples. */
export function paraBusca(filtros: Filters): Record<string, unknown> {
  const um = <T>(itens?: T[]) => (itens?.length === 1 ? itens[0] : itens);
  return semVazios({
    finalidade: filtros.finalidade,
    tipo: um(filtros.tipos),
    cidade: filtros.cidade,
    bairro: um(filtros.bairros),
    preco_min: filtros.precoMin,
    preco_max: filtros.precoMax,
    quartos: filtros.quartosMin,
    vagas: filtros.vagasMin,
    area: filtros.areaMin,
    ordem: filtros.ordem,
  });
}

/** Quantos filtros estão ligados (a ordem não conta). */
export const quantos = (filtros: Filters): number =>
  Object.keys(filtros).filter((campo) => campo !== 'ordem').length;

const area = (imovel: ListingCard) => imovel.areaUtil ?? imovel.areaTotal;

/** Relevância é a ordem que o servidor mandou. Sem valor (vendido, sem área) vai para o fim. */
export function ordenar(imoveis: readonly ListingCard[], ordem?: SortOrder): ListingCard[] {
  if (!ordem || ordem === 'relevancia') return [...imoveis];
  const valor = ordem.startsWith('preco') ? (i: ListingCard) => i.preco : area;
  const sentido = ordem.endsWith('asc') ? 1 : -1;
  return [...imoveis].sort((a, b) => {
    const [x, y] = [valor(a), valor(b)];
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return (x - y) * sentido;
  });
}
