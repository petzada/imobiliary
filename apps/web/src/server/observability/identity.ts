import '@tanstack/react-start/server-only';

/**
 * Quem está logado no painel, para o PostHog (D28). Só é consultado em rotas de `(painel)`.
 * E09: devolver o id do usuário da sessão (nunca e-mail ou nome); sem sessão, `null`.
 */
export const identifyPanelUser: (request: Request) => Promise<string | null> = () =>
  Promise.resolve(null);
