// A interface dos canais de aviso (RF-52, RF-57). Trocar o provedor de um canal é escrever outra
// implementação; o consumidor da fila não muda. Destino e mensagem têm dado pessoal: nenhum
// canal registra em log, e os erros levam só um código.
import type { AvisoPush, InscricaoPush } from './web-push';

export type Canal = 'whatsapp' | 'email' | 'push';

export interface Destinos {
  /** Telefone brasileiro com DDD, só dígitos (`PhoneBr`). */
  whatsapp: { telefone: string };
  email: { email: string };
  push: { inscricao: InscricaoPush };
}

export interface Mensagem {
  /** A mesma em todas as tentativas do mesmo envio: provedor que aceitar usa como idempotência. */
  chave: string;
  assunto: string;
  /** Corpo do e-mail, já com o link. */
  texto: string;
  /** Mensagem curta de WhatsApp, já com o link. */
  curta: string;
  push: AvisoPush;
  /** Endereço completo do aviso, para canal que monta o próprio texto. */
  link: string | null;
}

export type Entrega =
  | { resultado: 'enviado'; externoId?: string }
  /** O destino deixou de existir (aparelho que cancelou os avisos): pode apagar. */
  | { resultado: 'destino_expirado' };

export interface NotificationChannel<C extends Canal = Canal> {
  readonly canal: C;
  /** Falha sai como `FalhaDeEnvio`. */
  enviar(destino: Destinos[C], mensagem: Mensagem): Promise<Entrega>;
}

export class FalhaDeEnvio extends Error {
  override name = 'FalhaDeEnvio';
  constructor(
    /** Curto e sem dado pessoal: vai para `notification.erro`. */
    readonly codigo: string,
    /** `true`: vale tentar de novo. */
    readonly temporaria: boolean,
  ) {
    super(`Envio falhou: ${codigo}`);
  }
}

/** Resposta HTTP que não deu certo: limite, indisponibilidade e tempo esgotado voltam depois. */
export const falhaHttp = (prefixo: string, status: number) =>
  new FalhaDeEnvio(`${prefixo}_${status}`, status === 408 || status === 429 || status >= 500);

/** Qualquer erro de envio vira `FalhaDeEnvio`; o desconhecido (rede, tempo) é temporário. */
export const comoFalha = (erro: unknown): FalhaDeEnvio =>
  erro instanceof FalhaDeEnvio ? erro : new FalhaDeEnvio('sem_resposta', true);

export interface Enviado<C extends Canal> {
  destino: Destinos[C];
  mensagem: Mensagem;
}

/** Implementação falsa dos testes e do desenvolvimento: nada sai da máquina. */
export function canalFalso<C extends Canal>(
  canal: C,
  responder: (envio: Enviado<C>) => Entrega | Promise<Entrega> = () => ({ resultado: 'enviado' }),
) {
  const enviados: Enviado<C>[] = [];
  return {
    canal,
    enviados,
    async enviar(destino: Destinos[C], mensagem: Mensagem) {
      enviados.push({ destino, mensagem });
      return responder({ destino, mensagem });
    },
  } satisfies NotificationChannel<C> & { enviados: Enviado<C>[] };
}
