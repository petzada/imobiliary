// O que se pede a um modelo e o que volta. A implementação (Anthropic ou gravada) fica em
// `apps/jobs/src/ai`: só o servidor de filas fala com a IA.
import { type AiModel, custoMaximoEmMicroUsd, type UsoDeTokens } from './modelos';

export type ParteDoPedido =
  | { tipo: 'texto'; texto: string }
  | {
      tipo: 'imagem';
      mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
      base64: string;
      largura: number;
      altura: number;
    };

export interface PedidoDeIa {
  modelo: AiModel;
  /** Vai para `ai_job.prompt_versao`. */
  promptVersao: string;
  sistema: string;
  partes: readonly ParteDoPedido[];
  /** JSON Schema da resposta (saída estruturada). */
  esquema: Record<string, unknown>;
  /** Inclui o raciocínio do modelo. */
  maxTokensDeSaida: number;
  esforco: 'low' | 'medium' | 'high';
}

export interface RespostaDeIa {
  texto: string;
  parada: 'fim' | 'limite' | 'recusa';
  /** Uma linha por modelo que rodou (o de recusa também cobra). */
  usos: readonly UsoDeTokens[];
}

export interface ClienteDeIa {
  gerar(pedido: PedidoDeIa): Promise<RespostaDeIa>;
}

/** A mensagem não repete nada do pedido nem da resposta da API: vai para log e rastreador. */
export class FalhaDaIa extends Error {
  constructor(
    /** `talvez`: sem resposta da API, então o valor reservado continua contado. */
    readonly cobranca: 'nao' | 'talvez',
    readonly temporaria: boolean,
    status?: number,
  ) {
    super(`Falha na API de IA${status ? ` (HTTP ${status})` : ''}`);
    this.name = 'FalhaDaIa';
  }
}

/** Folga para a moldura da mensagem e as instruções que a saída estruturada acrescenta. */
const FOLGA_DE_TOKENS = 2000;
/** Máximo de tokens que uma imagem ocupa nos modelos atuais. */
const TOKENS_MAXIMOS_POR_IMAGEM = 4784;

function bytesUtf8(texto: string): number {
  let bytes = 0;
  for (const letra of texto) {
    const codigo = letra.codePointAt(0)!;
    bytes += codigo < 0x80 ? 1 : codigo < 0x800 ? 2 : codigo < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** Teto de tokens de entrada: um token de texto tem ao menos um byte. */
export function tokensDeEntradaMaximos(pedido: PedidoDeIa): number {
  return pedido.partes.reduce(
    (total, parte) =>
      total +
      (parte.tipo === 'texto'
        ? bytesUtf8(parte.texto)
        : Math.min(
            TOKENS_MAXIMOS_POR_IMAGEM,
            Math.ceil((parte.largura * parte.altura) / 500) + 100,
          )),
    FOLGA_DE_TOKENS + bytesUtf8(pedido.sistema) + bytesUtf8(JSON.stringify(pedido.esquema)),
  );
}

/** O valor reservado antes de chamar a API, em milionésimos de dólar. */
export const reservaDoPedido = (pedido: PedidoDeIa) =>
  custoMaximoEmMicroUsd(pedido.modelo, tokensDeEntradaMaximos(pedido), pedido.maxTokensDeSaida);
