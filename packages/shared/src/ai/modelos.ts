// Modelos e preços da IA (§14, D10, D27). Preços da API da Anthropic em US$ por milhão de tokens,
// conferidos em 2026-12-02. Trocar modelo, preço ou prompt: PR com o relatório da E14-04.

/** Haiku é o padrão; o Sonnet só entra quando configurado no ambiente. */
export const AI_MODELS = ['claude-haiku-5-5', 'claude-sonnet-5-5'] as const;
export type AiModel = (typeof AI_MODELS)[number];
export const DEFAULT_AI_MODEL: AiModel = 'claude-haiku-5-5';

export interface FaixaDePreco {
  /** Vale para pedidos com até tantos tokens de entrada; a última faixa não tem limite. */
  ateTokensDeEntrada?: number;
  entrada: number;
  saida: number;
  escritaDeCache: number;
  leituraDeCache: number;
}

export const PRECOS: Readonly<Record<string, readonly FaixaDePreco[]>> = {
  'claude-haiku-5-5': [
    {
      ateTokensDeEntrada: 100_000,
      entrada: 0.1,
      saida: 0.5,
      escritaDeCache: 0.125,
      leituraDeCache: 0.01,
    },
    { entrada: 0.5, saida: 2.5, escritaDeCache: 0.625, leituraDeCache: 0.05 },
  ],
  'claude-sonnet-5-5': [{ entrada: 2, saida: 10, escritaDeCache: 2.5, leituraDeCache: 0.1 }],
  // Só atende quando o Sonnet 5.5 recusa um pedido (`MODELO_DE_RECUSA`).
  'claude-sonnet-5': [{ entrada: 2, saida: 10, escritaDeCache: 2.5, leituraDeCache: 0.2 }],
};

/**
 * Se o modelo recusar, a própria API repete o pedido neste outro, com preço conhecido (por isso
 * não usamos o modo `default`). O Haiku não tem essa opção.
 */
export const MODELO_DE_RECUSA: Readonly<Partial<Record<AiModel, string>>> = {
  'claude-sonnet-5-5': 'claude-sonnet-5',
};

export interface UsoDeTokens {
  modelo: string;
  entrada: number;
  saida: number;
  escritaDeCache?: number;
  leituraDeCache?: number;
}

function faixa(modelo: string, tokensDeEntrada: number): FaixaDePreco {
  const faixas = PRECOS[modelo];
  // Modelo sem preço aqui é contado pelo mais caro da tabela: nunca de graça.
  if (!faixas) {
    return Object.values(PRECOS)
      .flat()
      .reduce((a, b) => (b.saida > a.saida ? b : a));
  }
  return faixas.find((f) => tokensDeEntrada <= (f.ateTokensDeEntrada ?? Infinity))!;
}

/** Custo em milionésimos de dólar (1 token a US$ 1/milhão = 1), arredondado para cima. */
export function custoEmMicroUsd(usos: readonly UsoDeTokens[]): number {
  return usos.reduce((total, uso) => {
    const { entrada, saida, escritaDeCache = 0, leituraDeCache = 0 } = uso;
    const preco = faixa(uso.modelo, entrada + escritaDeCache + leituraDeCache);
    const custo =
      entrada * preco.entrada +
      saida * preco.saida +
      escritaDeCache * preco.escritaDeCache +
      leituraDeCache * preco.leituraDeCache;
    return total + Math.ceil(custo - 1e-6);
  }, 0);
}

/** Pior caso de um pedido, contando a repetição no modelo de recusa. É o valor reservado. */
export function custoMaximoEmMicroUsd(
  modelo: AiModel,
  tokensDeEntrada: number,
  tokensDeSaida: number,
): number {
  const recusa = MODELO_DE_RECUSA[modelo];
  return custoEmMicroUsd(
    [modelo, ...(recusa ? [recusa] : [])].map((m) => ({
      modelo: m,
      entrada: tokensDeEntrada,
      saida: tokensDeSaida,
    })),
  );
}
