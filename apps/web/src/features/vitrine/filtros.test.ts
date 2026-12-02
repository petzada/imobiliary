// A leitura dos filtros no navegador contra o contrato (`parseFilters`), a ida e volta pela URL
// do roteador e a ordenação (RF-20, E07-02).
import { matchesFilters } from '@imobiliary/map';
import {
  type Filters,
  parseFilters,
  serializeFilters,
  toListingCard,
} from '@imobiliary/shared/contracts';
import { demoListings } from '@imobiliary/shared/stubs';
import { defaultParseSearch, defaultStringifySearch } from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';
import { lerFiltros, ordenar, paraBusca, quantos } from './filtros';

const cards = demoListings.map(toListingCard);

const CASOS: Record<string, unknown>[] = [
  {},
  { finalidade: 'locacao', quartos: 2, cidade: 'Santo André' },
  { finalidade: 'aluguel', quartos: 0, vagas: 21, area: 1.5, ordem: 'qualquer' },
  { tipo: ['sobrado', 'casa', 'casa', 'castelo'], bairro: ['Vila Alice', 'Centro'] },
  { tipo: 'apartamento', bairro: 'Jardim', ordem: 'preco_desc' },
  { preco_min: 900000, preco_max: 300000, ordem: 'relevancia' },
  { preco_min: '300000', quartos: '2', area: 40, desconhecido: 'x', utm_source: 'instagram' },
  { cidade: '  ', bairro: [''], tipo: [], finalidade: ['venda', 'locacao'] },
  { quartos: [3, 4], preco_max: 1e13, vagas: 1, area: 1000000 },
];

describe('filtros da URL', () => {
  it.each(CASOS)('lê como o contrato: %j', (busca) => {
    expect(lerFiltros(busca)).toEqual(parseFilters(busca));
  });

  it.each(CASOS)('vai para a URL do roteador e volta igual: %j', (busca) => {
    const filtros = lerFiltros(busca);
    const url = defaultStringifySearch(paraBusca(filtros));
    expect(lerFiltros(defaultParseSearch(url))).toEqual(filtros);
    // A mesma URL também é lida pelo contrato (servidor, E08).
    expect(parseFilters(defaultParseSearch(url))).toEqual(filtros);
  });

  it('a URL canônica do contrato (parâmetro repetido) é lida igual', () => {
    const filtros: Filters = {
      finalidade: 'venda',
      tipos: ['casa', 'sobrado'],
      bairros: ['Vila Alice'],
      precoMax: 900000,
      quartosMin: 3,
      ordem: 'area_desc',
    };
    expect(lerFiltros(defaultParseSearch(`?${serializeFilters(filtros)}`))).toEqual(filtros);
  });

  it('um valor só fica simples na URL', () => {
    const url = defaultStringifySearch(
      paraBusca({ finalidade: 'locacao', tipos: ['casa'], quartosMin: 2 }),
    );
    expect(url).toBe('?finalidade=locacao&tipo=casa&quartos=2');
  });

  it('conta os filtros ligados, sem a ordem', () => {
    expect(quantos({})).toBe(0);
    expect(quantos({ ordem: 'preco_asc' })).toBe(0);
    expect(quantos({ finalidade: 'venda', tipos: ['casa', 'sobrado'], ordem: 'preco_asc' })).toBe(
      2,
    );
  });
});

describe('lista filtrada e ordenada', () => {
  it('locação com 2 quartos ou mais em Santo André (fluxo 7.2)', () => {
    const filtros = lerFiltros({ finalidade: 'locacao', quartos: 2, cidade: 'Santo André' });
    const ids = ordenar(cards, filtros.ordem)
      .filter((card) => matchesFilters(card, filtros))
      .map((card) => card.id);
    expect(ids).toEqual(['a4', 'h4']);
  });

  it('relevância mantém a ordem do servidor', () => {
    expect(ordenar(cards).map((c) => c.id)).toEqual(cards.map((c) => c.id));
    expect(ordenar(cards, 'relevancia')).not.toBe(cards);
  });

  it('preço e área nos dois sentidos; sem valor vai para o fim', () => {
    const precos = (ordem: 'preco_asc' | 'preco_desc') => ordenar(cards, ordem).map((c) => c.preco);
    expect(precos('preco_asc')).toEqual([2300, 3200, 3900, 465000, 720000, 1480000, 2350000, null]);
    expect(precos('preco_desc')).toEqual([
      2350000,
      1480000,
      720000,
      465000,
      3900,
      3200,
      2300,
      null,
    ]);
    const areas = ordenar(cards, 'area_desc').map((c) => c.areaUtil ?? c.areaTotal);
    expect(areas).toEqual([...areas].sort((a, b) => b! - a!));
    expect(ordenar(cards, 'area_asc')[0]!.id).toBe('a3');
  });
});
