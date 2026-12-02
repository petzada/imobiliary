import { createFileRoute, Outlet, useLocation } from '@tanstack/react-router';

import { temMoldura } from './-layout/itens';
import { Moldura } from './-layout/Moldura';
import { CabecalhoPwa } from './-pwa/CabecalhoPwa';
import { usePwa } from './-pwa/usePwa';

// Layout do painel (E09). As rotas filhas leem a conta em `Route.useRouteContext().painel` e
// desenham só o próprio `<main>`: a navegação é da moldura (`-layout`).
export const Route = createFileRoute('/(painel)')({
  // Carregada sob demanda: o pacote principal é o mesmo da vitrine.
  beforeLoad: async ({ location }) => (await import('./-org/guarda')).guardarPainel(location),
  component: Painel,
});

function Painel() {
  // `org` é a do host: na vitrine não há app instalável nem service worker.
  const { org, painel } = Route.useRouteContext();
  const caminho = useLocation({ select: (local) => local.pathname });
  usePwa({ naVitrine: Boolean(org), userId: painel?.atual ? painel.sessao.userId : null });
  // Telas de entrada (sem sessão ou sem organização) e fluxos de tela cheia ficam sem moldura.
  const conta = painel?.atual && temMoldura(caminho) ? { painel, atual: painel.atual } : null;
  return (
    <>
      {!org && <CabecalhoPwa />}
      {conta ? (
        <Moldura {...conta}>
          <Outlet />
        </Moldura>
      ) : (
        <Outlet />
      )}
    </>
  );
}
