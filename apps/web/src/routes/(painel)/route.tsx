import { createFileRoute, Outlet } from '@tanstack/react-router';

// Layout do painel (E09): a navegação entra aqui (E09-06). As rotas filhas leem a conta em
// `Route.useRouteContext().painel`.
export const Route = createFileRoute('/(painel)')({
  // Carregada sob demanda: o pacote principal é o mesmo da vitrine.
  beforeLoad: async ({ location }) => (await import('./-org/guarda')).guardarPainel(location),
  component: Outlet,
});
