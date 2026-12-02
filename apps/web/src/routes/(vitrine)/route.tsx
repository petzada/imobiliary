import uiCss from '@imobiliary/ui/styles.css?url';
import {
  createFileRoute,
  Outlet,
  useLocation,
  useNavigate,
  useParams,
} from '@tanstack/react-router';
import { useEffect } from 'react';
import { caminhoDoImovel } from '../../features/vitrine/Cartao';
import { trackVitrineView } from '../../features/vitrine/events';
import { paraBusca } from '../../features/vitrine/filtros';
import { textos } from '../../features/vitrine/textos';
import { Vitrine } from '../../features/vitrine/Vitrine';
import vitrineCss from '../../features/vitrine/vitrine.css?url';

// Layout da vitrine (E07): cabeçalho, lista e mapa ficam montados enquanto a ficha abre e fecha
// na rota filha. O bloqueio por estado da conta (E07-11) entra aqui.
export const Route = createFileRoute('/(vitrine)')({
  // Os dados vêm no HTML: abrir a página não chama o servidor de novo (§9.7).
  loader: async () => (await import('../../features/vitrine/carregar')).carregarVitrine(),
  // Filtrar e abrir imóvel não recarregam a carteira; o cache de edge já vale 60 s.
  staleTime: 5 * 60_000,
  // Um arquivo só para a tela e seus estados: cada arquivo a mais custa um pedido no JS inicial.
  codeSplitGroupings: [['component', 'errorComponent', 'pendingComponent']],
  head: ({ loaderData }) => ({
    meta: loaderData ? [{ title: loaderData.cabecalho.org.nomeVitrine }] : [],
    links: [
      { rel: 'stylesheet', href: uiCss },
      { rel: 'stylesheet', href: vitrineCss },
    ],
  }),
  component: VitrineLayout,
  pendingComponent: () => (
    <main className="vt-carregando" aria-busy="true">
      <p className="ui-visually-hidden">{textos.carregando}</p>
      {[0, 1, 2].map((i) => (
        <span key={i} className="ui-skeleton" data-shape="block" />
      ))}
    </main>
  ),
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
  const busca = useLocation({ select: (local) => local.search as Record<string, unknown> });
  // `/{slug}-{codigo}` da rota filha: o código não tem hífen.
  const codigo = useParams({
    strict: false,
    select: (params) => (params as { imovel?: string }).imovel?.split('-').at(-1),
  });
  const selecionado = imoveis.find((imovel) => imovel.codigo === codigo);
  const navigate = useNavigate();
  return (
    <Vitrine
      cabecalho={cabecalho}
      imoveis={imoveis}
      busca={busca}
      selecionado={selecionado?.id ?? null}
      onFiltros={(filtros) =>
        void navigate({ to: '.', search: paraBusca(filtros) as never, replace: true })
      }
      onSelecionar={(id) => {
        const imovel = imoveis.find((item) => item.id === id);
        void navigate(
          imovel
            ? { to: '/$imovel', params: { imovel: caminhoDoImovel(imovel) }, search: true as never }
            : { to: '/vitrine', search: true as never },
        );
      }}
    >
      <Outlet />
    </Vitrine>
  );
}
