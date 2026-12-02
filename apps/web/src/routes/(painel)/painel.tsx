// Início do painel (T9). As telas ficam em `-layout/Inicio`. Só o `component` é separado do
// pacote principal (o mesmo da vitrine) pelo roteador; os outros dois são carregados sob demanda.
import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router';

import authCss from './-auth/auth.css?url';
import { textos } from './-auth/textos';
import { Inicio } from './-layout/Inicio';
import { textosOrg } from './-org/textos';
import pwaCss from './-pwa/pwa.css?url';

export const Route = createFileRoute('/(painel)/painel')({
  loader: async () => {
    const conta = await (await import('../../server/org/functions')).orgGet({ data: {} });
    if (conta.organizacao.creciValidadoEm) return { ...conta, creci: null };
    const { buscarSituacaoDoCreci } = await import('../../server/org/onboarding-funcoes');
    return { ...conta, creci: await buscarSituacaoDoCreci() };
  },
  head: () => ({
    meta: [{ title: `${textosOrg.inicio} · ${textos.marca}` }],
    // A folha da moldura (com a do início) vem do layout.
    links: [
      { rel: 'stylesheet', href: authCss },
      { rel: 'stylesheet', href: pwaCss },
    ],
  }),
  pendingMs: 300,
  pendingComponent: lazyRouteComponent(() => import('./-layout/Inicio'), 'Carregando'),
  errorComponent: lazyRouteComponent(() => import('./-layout/Inicio'), 'Falha'),
  component: Inicio,
});
