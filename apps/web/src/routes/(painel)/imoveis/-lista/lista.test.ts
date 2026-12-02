import { describe, expect, it } from 'vitest';

import { podeIrPara } from '../../../../server/listings/regras';
import { lerBusca, paraEntrada, POR_PAGINA, temFiltro } from './busca';
import { calcularFaixa } from './useJanela';

describe('filtros na URL', () => {
  it('aceita só o que conhece', () => {
    expect(
      lerBusca({
        status: ['pausado', 'inventado', 'pausado', 'rascunho'],
        finalidade: 'venda',
        cidade: '  Santo André ',
        fila: true,
        lixeira: 'sim',
        pagina: '3',
        outro: 1,
      }),
    ).toEqual({
      status: ['pausado', 'rascunho'],
      finalidade: 'venda',
      cidade: 'Santo André',
      fila: true,
      pagina: 3,
    });
    expect(lerBusca({ status: 'publicado', finalidade: 'todas', pagina: -2, fila: false })).toEqual(
      {},
    );
  });

  it('vira a entrada de listings.list', () => {
    expect(paraEntrada({})).toEqual({ lixeira: false, pagina: 1, porPagina: POR_PAGINA });
    expect(paraEntrada({ status: ['pausado'], fila: true, lixeira: true, pagina: 2 })).toEqual({
      status: ['pausado'],
      precisaLocalizacao: true,
      lixeira: true,
      pagina: 2,
      porPagina: POR_PAGINA,
    });
  });

  it('lixeira e página não contam como filtro', () => {
    expect(temFiltro({ lixeira: true, pagina: 2 })).toBe(false);
    expect(temFiltro({ cidade: 'Mauá' })).toBe(true);
  });
});

describe('janela da lista virtualizada', () => {
  const tela = { topo: 200, alturaVisivel: 800 };

  it('no topo, desenha a tela e a sobra', () => {
    expect(calcularFaixa(tela, 500, 72, 6)).toEqual({ inicio: 0, fim: 15 });
  });

  it('rolando, acompanha a área visível com sobra nas duas pontas', () => {
    // 7.200 px de lista já passaram: a primeira linha visível é a 100.
    const faixa = calcularFaixa({ ...tela, topo: -7200 }, 500, 72, 6);
    expect(faixa).toEqual({ inicio: 94, fim: 118 });
  });

  it('500 imóveis nunca passam de algumas dezenas de linhas no DOM', () => {
    for (let topo = 200; topo > -500 * 72; topo -= 37) {
      const { inicio, fim } = calcularFaixa({ ...tela, topo }, 500, 72, 6);
      expect(fim - inicio).toBeLessThanOrEqual(25);
      expect(inicio).toBeGreaterThanOrEqual(0);
      expect(fim).toBeLessThanOrEqual(500);
    }
  });

  it('lista curta ou fora da tela não quebra', () => {
    expect(calcularFaixa(tela, 0, 72)).toEqual({ inicio: 0, fim: 0 });
    expect(calcularFaixa(tela, 3, 72)).toEqual({ inicio: 0, fim: 3 });
    expect(calcularFaixa({ ...tela, topo: -90_000 }, 500, 72)).toEqual({ inicio: 499, fim: 500 });
  });
});

describe('ações oferecidas por status', () => {
  const venda = { status: 'publicado', finalidade: 'venda', excluido: false } as const;

  it('não oferece o que o servidor recusaria nem o que não muda nada', () => {
    expect(podeIrPara(venda, 'pausado')).toBe(true);
    expect(podeIrPara(venda, 'publicado')).toBe(false);
    expect(podeIrPara(venda, 'alugado')).toBe(false);
    expect(podeIrPara({ ...venda, status: 'rascunho' }, 'pausado')).toBe(false);
    expect(podeIrPara({ ...venda, status: 'vendido' }, 'publicado')).toBe(true);
  });
});
