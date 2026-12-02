// Preferências de aviso de cada pessoa (`notifications.preferences`). O WhatsApp é o opt-in
// registrado em `user.aviso_whatsapp_optin` (D22, RF-57): nasce desligado. Os demais ficam em
// `user.preferencias_notificacao`.
import type { NotificationPreferences } from '../contracts';

type Guardadas = Omit<NotificationPreferences, 'whatsapp'>;

export const PREFERENCIAS_PADRAO: Readonly<Guardadas> = {
  email: true,
  push: true,
  resumoDiario: false,
};

export interface ContaComAvisos {
  avisoWhatsappOptin: boolean;
  preferenciasNotificacao: unknown;
}

/** O que estiver faltando ou fora do formato vale o padrão. */
export function lerPreferencias(conta: ContaComAvisos): NotificationPreferences {
  const gravadas = (conta.preferenciasNotificacao ?? {}) as Record<string, unknown>;
  const ler = (nome: keyof Guardadas) => {
    const valor = gravadas[nome];
    return typeof valor === 'boolean' ? valor : PREFERENCIAS_PADRAO[nome];
  };
  return {
    whatsapp: conta.avisoWhatsappOptin,
    email: ler('email'),
    push: ler('push'),
    resumoDiario: ler('resumoDiario'),
  };
}

/** Valor novo da coluna. `whatsapp` fica fora: muda pelo registro de consentimento. */
export function preferenciasParaGravar(
  conta: ContaComAvisos,
  alterar: { [N in keyof Guardadas]?: boolean | undefined },
): Guardadas {
  const { email, push, resumoDiario } = lerPreferencias(conta);
  return {
    email: alterar.email ?? email,
    push: alterar.push ?? push,
    resumoDiario: alterar.resumoDiario ?? resumoDiario,
  };
}
