// Plano B (RF-57, §13): WhatsApp Cloud API oficial. Pronta e testada, mas DESLIGADA: nenhum
// ambiente a monta. Ativar é uma decisão à parte (conta na Meta, modelo de mensagem aprovado,
// rate card do dia) e a troca é só em `apps/jobs/src/notify/ambiente.ts`.
import { comoFalha, falhaHttp, type Mensagem, type NotificationChannel } from './canal';
import { type Buscar, buscarPadrao, web } from './web';

export interface ContaCloudApi {
  token: string;
  /** Id do número da plataforma na Meta. */
  numeroId: string;
  /**
   * Modelo aprovado, categoria `utility`, em pt_BR, com três variáveis no corpo: título, frase e
   * link. Mensagem iniciada pela empresa só sai por modelo.
   */
  modelo: string;
  versao?: string;
  buscar?: Buscar;
  prazoMs?: number;
}

/** Variável de modelo não aceita quebra de linha, tabulação nem espaços seguidos. */
const variavel = (texto: string) => ({
  type: 'text',
  text: texto.replace(/\s+/g, ' ').trim(),
});

export class CloudApiChannel implements NotificationChannel<'whatsapp'> {
  readonly canal = 'whatsapp';

  constructor(private readonly conta: ContaCloudApi) {}

  async enviar({ telefone }: { telefone: string }, { push, link }: Mensagem) {
    const { token, numeroId, modelo, versao = 'v23.0' } = this.conta;
    const { buscar = buscarPadrao, prazoMs = 8000 } = this.conta;
    const url = `https://graph.facebook.com/${versao}/${encodeURIComponent(numeroId)}/messages`;
    try {
      const resposta = await buscar(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: `55${telefone}`,
          type: 'template',
          template: {
            name: modelo,
            language: { code: 'pt_BR' },
            components: [
              {
                type: 'body',
                parameters: [push.titulo, push.texto, link ?? '-'].map(variavel),
              },
            ],
          },
        }),
        redirect: 'manual',
        signal: web.AbortSignal.timeout(prazoMs),
      });
      if (!resposta.ok) throw falhaHttp('cloud_api', resposta.status);
      const corpo = (await resposta.json().catch(() => null)) as {
        messages?: { id?: unknown }[];
      } | null;
      const id = corpo?.messages?.[0]?.id;
      return { resultado: 'enviado' as const, ...(typeof id === 'string' && { externoId: id }) };
    } catch (erro) {
      throw comoFalha(erro);
    }
  }
}
