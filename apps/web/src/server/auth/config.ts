// Configuração da autenticação a partir das variáveis do Worker. Segredos: `wrangler secret`
// em produção; no `pnpm dev`, o `.dev.vars` da raiz (vars-locais.mjs). Faltou algo, a resposta é
// fechada: e-mail e Turnstile falsos só existem com `AUTH_MODO=local` e em endereço local.
import { ApiException } from '@imobiliary/shared/contracts';

export interface VariaveisAuth {
  AUTH_MODO?: string;
  /** Pelo menos 32 caracteres. Assina cookies e cifra o segredo do TOTP. */
  BETTER_AUTH_SECRET?: string;
  /** Domínio raiz do produto (`https://imobiliary.com.br`). Obrigatório fora do modo local. */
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
  const { hostname } = url;
  return vars.AUTH_MODO === 'local' && (LOCAIS.has(hostname) || hostname.endsWith('.localhost'));
}

const semWww = (host: string) => host.replace(/^www\./, '');

/**
 * Origem em que a autenticação atende (§10.3): o domínio raiz ou um subdomínio dele, cada um com
 * os próprios cookies e links. Domínio próprio de cliente (`null`) não autentica: o dono controla
 * o DNS. O host só é escolhido entre os nossos, nunca vira destino arbitrário nos e-mails.
 */
export function origemDoPainel(vars: VariaveisAuth, url: URL): string | null {
  if (ehModoLocal(vars, url)) return url.origin;
  if (!vars.BETTER_AUTH_URL) return null;
  const painel = new URL(vars.BETTER_AUTH_URL);
  const raiz = semWww(painel.hostname);
  const nosso =
    url.protocol === painel.protocol &&
    url.port === painel.port &&
    (semWww(url.hostname) === raiz || url.hostname.endsWith(`.${raiz}`));
  return nosso ? url.origin : null;
}

/** O Google só aceita endereços de retorno cadastrados: nada de um por subdomínio. */
export function credenciaisGoogle(vars: VariaveisAuth, url: URL) {
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = vars;
  const principal = ehModoLocal(vars, url)
    ? LOCAIS.has(url.hostname)
    : url.origin === (vars.BETTER_AUTH_URL && new URL(vars.BETTER_AUTH_URL).origin);
  return principal && clientId && clientSecret ? { clientId, clientSecret } : undefined;
}

export function configPublica(vars: VariaveisAuth, url: URL): ConfigPublica {
  const { TURNSTILE_SITE_KEY: site, TURNSTILE_SECRET_KEY: secret } = vars;
  return {
    google: Boolean(credenciaisGoogle(vars, url)),
    turnstileSiteKey: site && secret ? site : null,
  };
}

export function enderecos(vars: VariaveisAuth, url: URL) {
  const local = ehModoLocal(vars, url);
  const segredo = vars.BETTER_AUTH_SECRET;
  if (!segredo || segredo.length < 32 || (!local && !vars.BETTER_AUTH_URL)) {
    throw new ApiException('servico_indisponivel');
  }
  const baseURL = origemDoPainel(vars, url);
  if (!baseURL) throw new ApiException('nao_encontrado');
  return { local, segredo, baseURL };
}
