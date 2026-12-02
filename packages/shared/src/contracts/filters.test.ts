import { describe, expect, it } from 'vitest';

import { type Filters, filtersToEntries, parseFilters, serializeFilters } from '../index';

const filters: Filters = {
  finalidade: 'venda',
  tipos: ['casa', 'sobrado'],
  cidade: 'Santo André',
  bairros: ['Jardim Bela Vista', 'Vila A&B, 2=%'],
  precoMin: 300000,
  precoMax: 900000,
  quartosMin: 2,
  vagasMin: 1,
  areaMin: 60,
  ordem: 'preco_asc',
};

// O pacote compila sem tipos de DOM; o `URLSearchParams` real existe no ambiente do teste.
const { URLSearchParams } = globalThis as unknown as {
  URLSearchParams: new (init: [string, string][]) => Iterable<[string, string]> & {
    toString(): string;
  };
};

describe('filtros na URL (RF-20)', () => {
  it('vai e volta sem perder nada', () => {
    expect(parseFilters(serializeFilters(filters))).toEqual(filters);
    expect(parseFilters(`?${serializeFilters(filters)}`)).toEqual(filters);
    expect(parseFilters(new URLSearchParams(filtersToEntries(filters)))).toEqual(filters);
  });

  it('entende o que o navegador gera', () => {
    const query = new URLSearchParams(filtersToEntries(filters)).toString();
    expect(parseFilters(query)).toEqual(filters);
  });

  it('lê o objeto de busca do roteador', () => {
    expect(parseFilters({ tipo: 'casa', quartos: 3, bairro: ['Centro'], x: { y: 1 } })).toEqual({
      tipos: ['casa'],
      quartosMin: 3,
      bairros: ['Centro'],
    });
  });

  it('é canônico: ordem, repetição e valores padrão não mudam a URL', () => {
    const a = parseFilters('tipo=sobrado&tipo=casa&tipo=casa&finalidade=venda&ordem=relevancia');
    expect(serializeFilters(a)).toBe('finalidade=venda&tipo=casa&tipo=sobrado');
    expect(serializeFilters({})).toBe('');
  });

  it('descarta só o que for inválido', () => {
    const query =
      'finalidade=x&tipo=castelo&tipo=casa&preco_min=-1&preco_max=1e9&quartos=0&vagas=&area=60&utm_source=ig&cidade=%E0%A4%A';
    expect(parseFilters(query)).toEqual({ tipos: ['casa'], areaMin: 60 });
  });

  it('desinverte a faixa de preço', () => {
    expect(parseFilters('preco_min=900&preco_max=100')).toEqual({ precoMin: 100, precoMax: 900 });
  });
});
