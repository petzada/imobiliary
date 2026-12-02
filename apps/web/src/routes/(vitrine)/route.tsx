import uiCss from '@imobiliary/ui/styles.css?url';
import { createFileRoute, Outlet } from '@tanstack/react-router';
import { useEffect } from 'react';
import { trackVitrineView } from '../../features/vitrine/events';
import { textos } from '../../features/vitrine/textos';
import { Vitrine } from '../../features/vitrine/Vitrine';
import vitrineCss from '../../features/vitrine/vitrine.css?url';

// Layout da vitrine (E07): cabeçalho, lista e mapa ficam montados enquanto a ficha abre e fecha
// na rota filha. O bloqueio por estado da conta (E07-11) entra aqui.
export const Route = createFileRoute('/(vitrine)')({
  // Os dados vêm no HTML: abrir a página não chama o servidor de novo (§9.7).
  loader: async () => (await import('../../features/vitrine/carregar')).carregarVitrine(),
  staleTime: 60_000,
  // Um arquivo só para a tela e o erro: cada arquivo a mais custa um pedido no JS inicial.
  codeSplitGroupings: [['component', 'errorComponent']],
  head: ({ loaderData }) => ({
    meta: loaderData ? [{ title: loaderData.cabecalho.org.nomeVitrine }] : [],
    links: [
      { rel: 'stylesheet', href: uiCss },
      { rel: 'stylesheet', href: vitrineCss },
    ],
  }),
  component: VitrineLayout,
  errorComponent: ({ reset }) => (
    <main className="vt-erro" role="alert">
      <h1>{textos.erro}</h1>
      <button type="button" className="ui-button" data-variant="primary" onClick={reset}>
        {textos.tentar}
      </button>
    </main>
  ),
});

function VitrineLayout() {
  useEffect(trackVitrineView, []);
  const { cabecalho, imoveis } = Route.useLoaderData();
  return (
    <Vitrine cabecalho={cabecalho} imoveis={imoveis}>
      <Outlet />
    </Vitrine>
  );
}
