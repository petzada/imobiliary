/* eslint-disable @typescript-eslint/only-throw-error -- `throw redirect()` é a API do roteador */
import { createFileRoute, notFound, Outlet, redirect } from '@tanstack/react-router';

import { DESTINOS } from '../../server/auth/regras';
import { buscarAcessoAdmin } from '../../server/org/funcoes';

// Layout do admin da plataforma (E16). Guarda das telas; as `admin.*` conferem de novo com
// `fnDaPlataforma` (`server/org`). Para quem não é admin, a área não existe.
export const Route = createFileRoute('/(admin)')({
  beforeLoad: async ({ location }) => {
    const acesso = await buscarAcessoAdmin();
    if (acesso === 'entrar')
      throw redirect({ to: '/entrar', search: { redirecionar: location.href } });
    if (acesso === 'duas_etapas') throw redirect({ href: DESTINOS.duasEtapas });
    if (acesso === 'negado') throw notFound();
  },
  component: Outlet,
});
