// Turnstile (RNF-22) atrás de uma interface.
import type { VariaveisAuth } from './config';

export interface Captcha {
  verificar(token: string, ip: string | null): Promise<boolean>;
}

export function turnstile(secret: string, buscar: typeof fetch = fetch): Captcha {
  return {
    async verificar(token, ip) {
      try {
        const resposta = await buscar('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ secret, response: token, ...(ip && { remoteip: ip }) }),
        });
        return resposta.ok && (await resposta.json<{ success?: boolean }>()).success === true;
      } catch {
        return false;
      }
    },
  };
}

/** Só no modo local: aceita qualquer resposta, menos `recusar`. */
export const captchaFalso: Captcha = {
  verificar: (token) => Promise.resolve(token !== 'recusar'),
};

/** Sem chaves fora do modo local, nenhum formulário passa. */
export const captchaFechado: Captcha = { verificar: () => Promise.resolve(false) };

export function criarCaptcha(vars: VariaveisAuth, local: boolean): Captcha {
  if (vars.TURNSTILE_SITE_KEY && vars.TURNSTILE_SECRET_KEY) {
    return turnstile(vars.TURNSTILE_SECRET_KEY);
  }
  return local ? captchaFalso : captchaFechado;
}
