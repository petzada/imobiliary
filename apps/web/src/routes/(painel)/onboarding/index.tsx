// Onboarding (T8, PRD §7.3). Fluxo de tela cheia; o passo fica na URL, então recarregar não
// perde o lugar. As telas ficam em `-passos`.
import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router';

import { cabecalho } from '../-auth/cabecalho';
import { titulos } from '../-titulos';
import { Onboarding } from './-passos/Onboarding';
import onboardingCss from './-passos/onboarding.css?url';
import { PASSOS, type Passo } from './-rota';

const base = cabecalho(titulos.primeirosPassos);

export const Route = createFileRoute('/(painel)/onboarding/')({
  validateSearch: (busca: Record<string, unknown>): { passo?: Passo } => {
    const passo = PASSOS.find((p) => p === busca.passo);
    return passo ? { passo } : {};
  },
  // Sob demanda: o que fica fora do `component` vai para o pacote principal (o da vitrine).
  loader: async () => (await import('../../../server/org/onboarding-funcoes')).buscarOnboarding(),
  head: () => {
    const { meta, links } = base();
    return { meta, links: [...links, { rel: 'stylesheet', href: onboardingCss }] };
  },
  pendingMs: 300,
  pendingComponent: lazyRouteComponent(() => import('./-passos/Estados'), 'Carregando'),
  errorComponent: lazyRouteComponent(() => import('./-passos/Estados'), 'Falha'),
  component: Onboarding,
});
