// Canais do Worker de filas a partir das variáveis. Chaves são segredos (`wrangler secret`, ou
// `apps/jobs/.dev.vars` na execução local).
import {
  canalFalso,
  canalPush,
  emailResend,
  vapidDe,
  type VariaveisPush,
  webPush,
} from '@imobiliary/shared/notify';
import type { Canais } from './executar';

export interface AmbienteDeAvisos extends VariaveisPush {
  RESEND_API_KEY?: string;
  EMAIL_REMETENTE?: string;
  /** Origem do domínio raiz, para os links. */
  PAINEL_URL?: string;
  /** `falso`: canal sem chave finge o envio (só dev e preview). Em prod, sem chave, é falha. */
  AVISOS_SEM_CHAVE?: string;
}

const PAINEL_PADRAO = 'https://imobiliary.com.br';

export function dependenciasDoAmbiente(env: AmbienteDeAvisos) {
  const falso = env.AVISOS_SEM_CHAVE === 'falso';
  const vapid = vapidDe(env);
  const canais: Canais = {
    email:
      env.RESEND_API_KEY && env.EMAIL_REMETENTE
        ? emailResend({ apiKey: env.RESEND_API_KEY, remetente: env.EMAIL_REMETENTE })
        : falso
          ? canalFalso('email')
          : undefined,
    push: vapid ? canalPush(webPush(vapid)) : falso ? canalFalso('push') : undefined,
  };
  return { canais, painel: env.PAINEL_URL || PAINEL_PADRAO };
}
