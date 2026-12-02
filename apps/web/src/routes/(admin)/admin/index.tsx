// Início do admin da plataforma: a fila de validação do CRECI (E16-01, T19). A página fica na URL.
import uiCss from '@imobiliary/ui/styles.css?url';
import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router';

import { titulos } from '../../(painel)/-titulos';
import creciCss from '../-creci/creci.css?url';
import { Fila } from '../-creci/Fila';

export const Route = createFileRoute('/(admin)/admin/')({
  validateSearch: (busca: Record<string, unknown>): { pagina?: number } => {
    const pagina = Number(busca.pagina);
    return Number.isInteger(pagina) && pagina > 1 ? { pagina } : {};
  },
  loaderDeps: ({ search }) => ({ pagina: search.pagina ?? 1 }),
  // Sob demanda: o que fica fora do `component` vai para o pacote principal (o da vitrine).
  loader: async ({ deps }) =>
    (await import('../../../server/admin/functions')).adminCreciQueue({ data: deps }),
  head: () => ({
    meta: [{ title: `${titulos.filaDoCreci} · ${titulos.marca}` }],
    links: [
      { rel: 'stylesheet', href: uiCss },
      { rel: 'stylesheet', href: creciCss },
    ],
  }),
  pendingMs: 300,
  pendingComponent: lazyRouteComponent(() => import('../-creci/Estados'), 'Carregando'),
  errorComponent: lazyRouteComponent(() => import('../-creci/Estados'), 'Falha'),
  component: Fila,
});
