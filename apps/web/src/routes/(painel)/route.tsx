import { createFileRoute, Outlet } from '@tanstack/react-router';

import { cabecalhoPwa } from './-pwa/cabecalho';
import { usePwa } from './-pwa/usePwa';

// Layout do painel (E09): a navegação entra aqui (E09-06). As rotas filhas leem a conta em
// `Route.useRouteContext().painel`.
export const Route = createFileRoute('/(painel)')({
  // Carregada sob demanda: o pacote principal é o mesmo da vitrine.
  beforeLoad: async ({ location }) => (await import('./-org/guarda')).guardarPainel(location),
  head: ({ match }) => cabecalhoPwa(match.context.org),
  component: Painel,
});

function Painel() {
  const { org, painel } = Route.useRouteContext();
  usePwa({ naVitrine: Boolean(org), userId: painel?.atual ? painel.sessao.userId : null });
  return <Outlet />;
}
