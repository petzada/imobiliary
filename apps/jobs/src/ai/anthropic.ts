// A API da Anthropic atrás da interface `ClienteDeIa`. Só as filas importam este arquivo.
import Anthropic from '@anthropic-ai/sdk';
import {
  type ClienteDeIa,
  FalhaDaIa,
  MODELO_DE_RECUSA,
  type ParteDoPedido,
  type PedidoDeIa,
  type RespostaDeIa,
} from '@imobiliary/shared/ai';

/** Menor que a posse de uma tentativa (`POSSE_MS`). */
const TEMPO_LIMITE_MS = 60_000;
const BETA_DE_RECUSA = 'server-side-fallback-2026-07-01';

const bloco = (parte: ParteDoPedido) =>
  parte.tipo === 'texto'
    ? { type: 'text' as const, text: parte.texto }
    : {
        type: 'image' as const,
        source: { type: 'base64' as const, media_type: parte.mimeType, data: parte.base64 },
      };

export function clienteAnthropic(apiKey: string, opcoes: { fetch?: typeof fetch } = {}) {
  // Sem repetição dentro do SDK: cada tentativa passa pela reserva do teto.
  const api = new Anthropic({ apiKey, maxRetries: 0, timeout: TEMPO_LIMITE_MS, ...opcoes });
  const cliente: ClienteDeIa = {
    async gerar(pedido) {
      const corpo = {
        model: pedido.modelo,
        max_tokens: pedido.maxTokensDeSaida,
        system: pedido.sistema,
        messages: [{ role: 'user' as const, content: pedido.partes.map(bloco) }],
        output_config: {
          effort: pedido.esforco,
          format: { type: 'json_schema' as const, schema: pedido.esquema },
        },
      };
      const recusa = MODELO_DE_RECUSA[pedido.modelo];
      try {
        const resposta = recusa
          ? await api.beta.messages.create({
              ...corpo,
              betas: [BETA_DE_RECUSA],
              fallbacks: [{ model: recusa }],
            })
          : await api.messages.create(corpo);
        return ler(resposta, pedido);
      } catch (erro) {
        throw falha(erro);
      }
    },
  };
  return cliente;
}

function ler(
  resposta: Anthropic.Message | Anthropic.Beta.BetaMessage,
  pedido: PedidoDeIa,
): RespostaDeIa {
  const blocos: readonly (Anthropic.ContentBlock | Anthropic.Beta.BetaContentBlock)[] =
    resposta.content;
  // Depois de uma troca de modelo, o que veio antes é resposta recusada pela metade.
  const depoisDaTroca = blocos.slice(blocos.findLastIndex((b) => b.type === 'fallback') + 1);
  const iteracoes = 'iterations' in resposta.usage ? (resposta.usage.iterations ?? []) : [];
  const porModelo = iteracoes.flatMap((i) =>
    i.type === 'message' || i.type === 'fallback_message' ? [uso(i.model ?? pedido.modelo, i)] : [],
  );
  return {
    texto: depoisDaTroca.map((b) => (b.type === 'text' ? b.text : '')).join(''),
    parada:
      resposta.stop_reason === 'refusal'
        ? 'recusa'
        : resposta.stop_reason === 'max_tokens'
          ? 'limite'
          : 'fim',
    usos: porModelo.length > 0 ? porModelo : [uso(pedido.modelo, resposta.usage)],
  };
}

const uso = (
  modelo: string,
  tokens: {
    input_tokens: number;
    output_tokens: number;
    cache_creation_input_tokens?: number | null;
    cache_read_input_tokens?: number | null;
  },
) => ({
  modelo,
  entrada: tokens.input_tokens,
  saida: tokens.output_tokens,
  escritaDeCache: tokens.cache_creation_input_tokens ?? 0,
  leituraDeCache: tokens.cache_read_input_tokens ?? 0,
});

/** Só o status sai daqui: o texto do erro da API pode repetir o pedido. */
function falha(erro: unknown): FalhaDaIa {
  if (erro instanceof Anthropic.APIError && typeof erro.status === 'number') {
    const status = erro.status;
    // Tempo esgotado no caminho: não dá para saber se a API atendeu.
    const semResposta = status === 408 || status === 504;
    const temporaria = semResposta || status === 409 || status === 429 || status >= 500;
    return new FalhaDaIa(semResposta ? 'talvez' : 'nao', temporaria, status);
  }
  return new FalhaDaIa('talvez', true);
}
