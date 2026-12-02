import { createFileRoute, Outlet } from '@tanstack/react-router';

import { CabecalhoPwa } from './-pwa/CabecalhoPwa';
import { usePwa } from './-pwa/usePwa';

// Layout do painel (E09): a navegação entra aqui (E09-06). As rotas filhas leem a conta em
// `Route.useRouteContext().painel`.
export const Route = createFileRoute('/(painel)')({
  // Carregada sob demanda: o pacote principal é o mesmo da vitrine.
  beforeLoad: async ({ location }) => (await import('./-org/guarda')).guardarPainel(location),
  component: Painel,
});

function Painel() {
  // `org` é a do host: na vitrine não há app instalável nem service worker.
  const { org, painel } = Route.useRouteContext();
  usePwa({ naVitrine: Boolean(org), userId: painel?.atual ? painel.sessao.userId : null });
  return (
    <>
      {!org && <CabecalhoPwa />}
      <Outlet />
    </>
  );
}
