// Configuração da autenticação a partir das variáveis do Worker. Segredos: `wrangler secret`
// em produção; no `pnpm dev`, o `.dev.vars` da raiz (vars-locais.ts). Faltou algo, a resposta é
// fechada: e-mail e Turnstile falsos só existem com `AUTH_MODO=local` e em endereço local.
import { ApiException } from '@imobiliary/shared/contracts';

export interface VariaveisAuth {
  AUTH_MODO?: string;
  /** Pelo menos 32 caracteres. Assina cookies e cifra o segredo do TOTP. */
  BETTER_AUTH_SECRET?: string;
  /** Endereço do painel, usado nos links dos e-mails. Obrigatório fora do modo local. */
  BETTER_AUTH_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  RESEND_API_KEY?: string;
  EMAIL_REMETENTE?: string;
  /** Só no modo local: o e-mail falso é enviado por POST a este endereço (testes). */
  EMAIL_CAPTURA_URL?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
}

/** O que a tela precisa saber; nada aqui é segredo. */
export interface ConfigPublica {
  google: boolean;
  turnstileSiteKey: string | null;
}

const LOCAIS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function ehModoLocal(vars: VariaveisAuth, url: URL): boolean {
  return vars.AUTH_MODO === 'local' && LOCAIS.has(url.hostname);
}

export function credenciaisGoogle(vars: VariaveisAuth) {
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = vars;
  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
}

export function configPublica(vars: VariaveisAuth): ConfigPublica {
  const { TURNSTILE_SITE_KEY: site, TURNSTILE_SECRET_KEY: secret } = vars;
  return {
    google: Boolean(credenciaisGoogle(vars)),
    turnstileSiteKey: site && secret ? site : null,
  };
}

export function enderecos(vars: VariaveisAuth, url: URL) {
  const local = ehModoLocal(vars, url);
  const segredo = vars.BETTER_AUTH_SECRET;
  // Fora do modo local o endereço é fixo: o cabeçalho Host não escolhe o destino dos links.
  const baseURL = vars.BETTER_AUTH_URL ?? (local ? url.origin : undefined);
  if (!segredo || segredo.length < 32 || !baseURL) {
    throw new ApiException('servico_indisponivel');
  }
  return { local, segredo, baseURL };
}
