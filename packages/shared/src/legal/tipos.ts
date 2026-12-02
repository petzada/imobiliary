// Retrato do que o visitante vê numa página, montado pelo coletor (`tests/legal/coletor.js`).
// As regras trabalham sobre ele e por isso rodam sem navegador.

export type Regra = 'registro' | 'creci' | 'publicacao' | 'distancia' | 'anuncio' | 'atribuicao';
export type Violacao = { regra: Regra; mensagem: string };

export type Trecho = {
  texto: string;
  fontePx: number;
  /** Recortado por um ancestral com `overflow` escondido (reticências, por exemplo). */
  cortado?: boolean;
};
/** Marcas `data-legal` que delimitam áreas da página. */
export type TipoEscopo = 'cabecalho' | 'ficha' | 'anuncio';
export type Escopo = { tipo: TipoEscopo; status: string | null };
/** Texto visível de um mesmo bloco. `escopos` são índices de `Pagina.escopos`, de fora para dentro. */
export type Bloco = {
  trechos: Trecho[];
  escopos: number[];
  /** `data-legal="texto-livre"`: título ou descrição escritos pelo corretor. */
  textoLivre: boolean;
  /** `data-medida`: comprimento que não é distância até um lugar. */
  medida: string | null;
};
/** Link, botão ou elemento marcado com `data-legal="contato"` ou `"preco"`. */
export type Controle = {
  rotulo: string;
  href: string | null;
  marca: string | null;
  escopos: number[];
};
export type Pagina = { escopos: Escopo[]; blocos: Bloco[]; controles: Controle[] };

export const textoDoBloco = (bloco: Bloco): string => bloco.trechos.map((t) => t.texto).join('');

/** Cada ocorrência de `regex` (com a flag `g`) num bloco, com os trechos que ela atravessa. */
export function ocorrencias(bloco: Bloco, regex: RegExp) {
  return [...textoDoBloco(bloco).matchAll(regex)].map((match) => {
    let inicio = 0;
    const trechos = bloco.trechos.filter(({ texto }) => {
      const de = inicio;
      inicio += texto.length;
      return de < match.index + match[0].length && inicio > match.index && texto.trim() !== '';
    });
    return { match, trechos };
  });
}
