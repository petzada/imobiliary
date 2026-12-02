// E-mails de conta (verificação, link de entrada, senha) atrás de uma interface. Os avisos do
// produto (`notify.send`) são da E11. Nunca registrar destinatário em log.
import type { VariaveisAuth } from './config';

export interface Email {
  para: string;
  assunto: string;
  texto: string;
  link: string;
}

export interface Mailer {
  enviar(email: Email): Promise<void>;
}

const mensagem = (para: string, assunto: string, link: string, validade?: string): Email => ({
  para,
  assunto,
  link,
  texto: [`${assunto} no Imobiliary:`, link, validade && `O link vale por ${validade}.`]
    .filter(Boolean)
    .join('\n\n'),
});

export const modelos = {
  verificacao: (para: string, link: string) =>
    mensagem(para, 'Confirme seu e-mail', link, '1 hora'),
  linkDeEntrada: (para: string, link: string) =>
    mensagem(para, 'Entre na conta', link, '10 minutos'),
  novaSenha: (para: string, link: string) => mensagem(para, 'Crie uma nova senha', link, '1 hora'),
  contaExistente: (para: string, link: string) => mensagem(para, 'Você já tem uma conta', link),
};

export function resend(apiKey: string, remetente: string, buscar: typeof fetch = fetch): Mailer {
  return {
    async enviar({ para, assunto, texto }) {
      const resposta = await buscar('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: remetente, to: [para], subject: assunto, text: texto }),
      });
      // O corpo do erro pode repetir o destinatário: só o status sai daqui.
      if (!resposta.ok) throw new Error(`Resend respondeu ${resposta.status}`);
    },
  };
}

/** Implementação local: nada sai da máquina. */
export function mailerFalso(capturaUrl?: string): Mailer {
  return {
    async enviar(email) {
      if (!capturaUrl) {
        console.info(`[e-mail falso] ${email.assunto}: ${email.link}`);
        return;
      }
      await fetch(capturaUrl, { method: 'POST', body: JSON.stringify(email) });
    },
  };
}

export function criarMailer(vars: VariaveisAuth, local: boolean): Mailer {
  if (vars.RESEND_API_KEY && vars.EMAIL_REMETENTE) {
    return resend(vars.RESEND_API_KEY, vars.EMAIL_REMETENTE);
  }
  if (local) return mailerFalso(vars.EMAIL_CAPTURA_URL);
  return { enviar: () => Promise.reject(new Error('Envio de e-mail sem configuração')) };
}
