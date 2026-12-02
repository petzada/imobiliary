// Regras de entrada usadas pelo servidor e pelas telas. Sem imports: vai para o navegador.
export const SENHA_MINIMA = 10;
/** Sessão: vence após 7 dias sem uso; renovada no máximo uma vez por dia. */
export const SESSAO_SEGUNDOS = 60 * 60 * 24 * 7;
/** Senhas erradas seguidas, por conta, antes do bloqueio. */
export const TENTATIVAS_POR_CONTA = 5;
export const BLOQUEIO_SEGUNDOS = 15 * 60;
/** E-mails de conta por endereço a cada hora. */
export const EMAILS_POR_HORA = 5;

export const DESTINOS = {
  painel: '/painel',
  verificado: '/verificar-email?confirmado=1',
  novaSenha: '/nova-senha',
  linkInvalido: '/entrar?erro=link',
  segundoFator: '/entrar?erro=segundo_fator',
  duasEtapas: '/entrar/duas-etapas',
  novaOrganizacao: '/cadastro/organizacao',
} as const;

/** Nome do cookie é o do `cookiePrefix`; em HTTPS o Better Auth acrescenta `__Secure-`. */
export const temCookieDeSessao = (cookie: string | null): boolean =>
  /(^|;\s*)(__Secure-)?imobiliary\.session_token=/.test(cookie ?? '');

/** Só caminhos deste site: nada de `//outro` ou `https://`. */
export const destinoSeguro = (valor: unknown): string =>
  typeof valor === 'string' && /^\/(?![/\\])[^\\\s]*$/.test(valor) ? valor : DESTINOS.painel;

/** Passa pela conferência da sessão (admin sem 2FA vai ativar) antes do destino. */
export const continuarEm = (destino: unknown): string =>
  `/entrar/continuar?redirecionar=${encodeURIComponent(destinoSeguro(destino))}`;
