// Painel — imóveis (T10, E10-01). O pacote principal é o mesmo da vitrine: aqui fica só o
// registro da rota. Tela, esqueleto, erro e a leitura dos filtros baixam juntos, sob demanda.
import { createFileRoute } from '@tanstack/react-router';

import { lerBusca, paraEntrada, type Busca } from './-lista/busca';
import { cabecalhoImoveis } from './-lista/cabecalho';
import { Carregando, Falha, Tela } from './-lista/Tela';

export const Route = createFileRoute('/(painel)/imoveis/')({
  // Só o tipo: quem confere os parâmetros é `lerBusca`, no `loader` e na tela.
  validateSearch: (busca: Record<string, unknown>) => busca as Busca,
  loaderDeps: ({ search }) => search,
  loader: async ({ deps }) =>
    (await import('../../../server/listings/functions')).listingsList({
      data: paraEntrada(lerBusca(deps)),
    }),
  head: cabecalhoImoveis,
  codeSplitGroupings: [['loader', 'component', 'pendingComponent', 'errorComponent']],
  component: Tela,
  pendingComponent: Carregando,
  errorComponent: Falha,
});
