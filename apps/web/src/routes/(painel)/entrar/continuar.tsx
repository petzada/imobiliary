/* eslint-disable @typescript-eslint/only-throw-error -- `throw redirect()` é a API do roteador */
// Passagem depois de qualquer entrada (senha, link, Google, código): sem sessão volta ao
// login; admin da plataforma sem 2FA ativa antes de seguir (RNF-23).
import { createFileRoute, redirect } from '@tanstack/react-router';

import { buscarSessao } from '../../../server/auth/funcoes';
import { destinoSeguro, DESTINOS } from '../../../server/auth/regras';

export const Route = createFileRoute('/(painel)/entrar/continuar')({
  validateSearch: (busca: Record<string, unknown>): { redirecionar?: string } => ({
    ...(typeof busca.redirecionar === 'string' && { redirecionar: busca.redirecionar }),
  }),
  beforeLoad: async ({ search }) => {
    const sessao = await buscarSessao();
    if (!sessao) throw redirect({ to: '/entrar' });
    const precisaAtivar = sessao.adminPlataforma && !sessao.doisFatores;
    throw redirect({
      href: precisaAtivar ? DESTINOS.duasEtapas : destinoSeguro(search.redirecionar),
    });
  },
});
