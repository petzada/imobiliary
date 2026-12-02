// E-mail pelo Resend (domínio com SPF, DKIM e DMARC: docs/runbook.md). Os e-mails de conta
// (verificação, senha) continuam em `apps/web/src/server/auth/email.ts`.
import { comoFalha, FalhaDeEnvio, falhaHttp, type NotificationChannel } from './canal';
import { buscarPadrao, type Buscar, web } from './web';

export interface ContaDeEmail {
  apiKey: string;
  /** `Imobiliary <avisos@dominio>`, num domínio verificado. */
  remetente: string;
  buscar?: Buscar;
  prazoMs?: number;
}

export function emailResend({
  apiKey,
  remetente,
  buscar = buscarPadrao,
  prazoMs = 10_000,
}: ContaDeEmail): NotificationChannel<'email'> {
  return {
    canal: 'email',
    async enviar({ email }, { chave, assunto, texto }) {
      try {
        const resposta = await buscar('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            authorization: `Bearer ${apiKey}`,
            'content-type': 'application/json',
            // Reentrega depois de resposta perdida não manda o mesmo e-mail duas vezes.
            'idempotency-key': chave,
          },
          body: JSON.stringify({ from: remetente, to: [email], subject: assunto, text: texto }),
          signal: web.AbortSignal.timeout(prazoMs),
        });
        // 409: o mesmo envio ainda está em andamento no Resend.
        if (resposta.status === 409) throw new FalhaDeEnvio('resend_409', true);
        // O corpo do erro pode repetir o destinatário: só o status sai daqui.
        if (!resposta.ok) throw falhaHttp('resend', resposta.status);
        const corpo = (await resposta.json().catch(() => null)) as { id?: unknown } | null;
        return {
          resultado: 'enviado',
          ...(typeof corpo?.id === 'string' && { externoId: corpo.id }),
        };
      } catch (erro) {
        throw comoFalha(erro);
      }
    },
  };
}
