import { createFileRoute, Outlet } from '@tanstack/react-router';

import { guardarPainel } from './-org/guarda';

// Layout do painel (E09): a navegação entra aqui (E09-06). As rotas filhas leem a conta em
// `Route.useRouteContext().painel`.
export const Route = createFileRoute('/(painel)')({
  beforeLoad: ({ location }) => guardarPainel(location),
  component: Outlet,
});
