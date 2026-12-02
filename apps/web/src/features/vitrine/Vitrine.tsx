// Estrutura da vitrine sobre o mapa (E07-01, E07-02, PRD §8 T1). Cabeçalho e lista saem no HTML
// do servidor; o mapa entra depois, por cima, sem empurrar nada (§8.1 item 1). A lista é o caminho
// completo sem o mapa (RNF-40): filtra, ordena e abre o imóvel.
import { matchesFilters } from '@imobiliary/map';
import type { Filters, ListingCard } from '@imobiliary/shared/contracts';
import {
  lazy,
  memo,
  type ReactNode,
  Suspense,
  type SyntheticEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Cabecalho } from './Cabecalho';
import { Cartao } from './Cartao';
import { type Altura, Gaveta } from './Gaveta';
import { type Busca, lerFiltros, ordenar, quantos } from './filtros';
import { textos } from './textos';
import type { VitrineHeader } from './tipos';

// Tudo o que é do mapa (casca do MapView, controles e ícones) e o painel de filtros ficam fora
// do JS inicial (§9.7): entram por `import()`.
const Mapa = lazy(() => import('./Mapa'));
const Filtros = lazy(() => import('./PainelFiltros'));

/** `null` = ainda conferindo; texto = o mapa não entra e a lista segue sozinha (RF-07). */
type SemMapa = keyof Pick<typeof textos.mapa, 'semSuporte' | 'indisponivel'>;

const LOCAL = /(^|\.)localhost$|^127\.0\.0\.1$/;
const origemDosTiles = (): string =>
  (import.meta.env.VITE_TILES_URL as string | undefined) ??
  (LOCAL.test(location.hostname) ? 'http://127.0.0.1:8788' : 'https://tiles.imobiliary.com.br');

export interface VitrineProps {
  cabecalho: VitrineHeader;
  imoveis: ListingCard[];
  /** A busca da URL: os filtros moram nela (RF-20). */
  busca: Busca;
  /** Imóvel aberto, pela rota. */
  selecionado: string | null;
  onFiltros: (filtros: Filters) => void;
  onSelecionar: (id: string | null) => void;
  /** Ficha do imóvel aberto (E07-03). */
  children?: ReactNode;
}

const Item = memo(function Item(props: {
  imovel: ListingCard;
  oculto: boolean;
  atual: boolean;
  prioridade: boolean;
}) {
  const { imovel, oculto, ...resto } = props;
  return (
    <li hidden={oculto} data-id={imovel.id}>
      <Cartao imovel={imovel} {...resto} />
    </li>
  );
});

const idDoCard = (evento: SyntheticEvent) =>
  (evento.target as Element).closest<HTMLElement>('[data-id]')?.dataset.id ?? null;

export function Vitrine(props: VitrineProps) {
  const { cabecalho, imoveis, busca, selecionado, onFiltros, onSelecionar, children } = props;
  // No celular a lista é a gaveta de baixo; no desktop, o CSS a mantém como painel à esquerda.
  const [gaveta, setGaveta] = useState<Altura>('peek');
  const [tiles, setTiles] = useState<string | null>(null);
  const [semMapa, setSemMapa] = useState<SemMapa | null>(null);
  const [destaque, setDestaque] = useState<string | null>(null);
  const [painel, setPainel] = useState(false);
  const lista = useRef<HTMLUListElement>(null);

  const filtros = useMemo(() => lerFiltros(busca), [busca]);
  const ordenados = useMemo(() => ordenar(imoveis, filtros.ordem), [imoveis, filtros.ordem]);
  // Todos os cards ficam montados: filtrar só esconde, sem recriar nada (meta: < 100 ms com 500).
  const visiveis = useMemo(
    () => new Set(ordenados.filter((i) => matchesFilters(i, filtros)).map((i) => i.id)),
    [ordenados, filtros],
  );
  const primeiro = ordenados.find((i) => visiveis.has(i.id))?.id;

  // Sem o manifesto dos tiles não há o que desenhar: o código do mapa nem é baixado.
  useEffect(() => {
    const origem = origemDosTiles();
    const pedido = new AbortController();
    fetch(`${origem}/coverage.json`, { signal: pedido.signal })
      .then((resposta) => (resposta.ok ? setTiles(origem) : setSemMapa('indisponivel')))
      .catch(() => pedido.signal.aborted || setSemMapa('indisponivel'));
    return () => pedido.abort();
  }, []);

  // Realce vindo do mapa e imóvel aberto: direto no elemento, sem redesenhar a lista.
  useEffect(() => {
    const card = destaque ? lista.current?.querySelector(`[data-id="${destaque}"]`) : null;
    card?.setAttribute('data-realce', '');
    return () => void card?.removeAttribute('data-realce');
  }, [destaque]);
  useEffect(() => {
    if (!selecionado) return;
    lista.current
      ?.querySelector(`[data-id="${selecionado}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selecionado]);

  const finalidade = (valor: 'venda' | 'locacao') => (
    <button
      type="button"
      className="ui-chip"
      aria-pressed={filtros.finalidade === valor}
      data-state={filtros.finalidade === valor ? 'on' : 'off'}
      onClick={() =>
        onFiltros({ ...filtros, finalidade: filtros.finalidade === valor ? undefined : valor })
      }
    >
      {textos.finalidade[valor]}
    </button>
  );
  const ligados = quantos(filtros);

  return (
    <main
      className="vt"
      data-tela="vitrine"
      data-gaveta={gaveta}
      data-ficha={selecionado ? '' : undefined}
    >
      <div className="vt-mapa">
        {tiles && !semMapa && (
          <Suspense fallback={null}>
            <Mapa
              tilesUrl={tiles}
              imoveis={imoveis}
              filtros={filtros}
              selecionado={selecionado}
              destaque={destaque}
              gaveta={gaveta}
              onSelecionar={onSelecionar}
              onDestaque={setDestaque}
              onSemMapa={setSemMapa}
            />
          </Suspense>
        )}
      </div>
      {semMapa && (
        <p className="vt-aviso" role="status">
          {textos.mapa[semMapa]}
        </p>
      )}
      {/* Coluna da esquerda no desktop; no celular, cabeçalho no topo e gaveta embaixo. */}
      <div className="vt-coluna">
        <Cabecalho {...cabecalho} />
        <Gaveta
          label={textos.imoveis}
          altura={gaveta}
          onAltura={setGaveta}
          textos={textos.gaveta}
          header={
            <div className="vt-barra">
              <h2 className="vt-lista-titulo" aria-live="polite">
                {textos.contagem(visiveis.size)}
              </h2>
              {finalidade('venda')}
              {finalidade('locacao')}
              <button
                type="button"
                className="ui-chip"
                aria-haspopup="dialog"
                onClick={() => setPainel(true)}
              >
                {textos.filtros.titulo}
                {ligados > 0 && ` · ${ligados}`}
              </button>
            </div>
          }
        >
          {visiveis.size === 0 && (
            <div className="vt-vazio">
              <p>{ligados ? textos.filtros.nenhum : textos.semImoveis}</p>
              {ligados > 0 && (
                <button type="button" className="ui-button" onClick={() => onFiltros({})}>
                  {textos.filtros.limpar}
                </button>
              )}
            </div>
          )}
          <ul
            ref={lista}
            className="vt-lista"
            // Um clique para todos os cards: abre o imóvel (ou fecha o aberto) sem recarregar.
            onClick={(evento) => {
              const id = idDoCard(evento);
              if (!id || evento.metaKey || evento.ctrlKey || evento.shiftKey) return;
              evento.preventDefault();
              onSelecionar(id === selecionado ? null : id);
            }}
            onMouseOver={(evento) => setDestaque(idDoCard(evento))}
            onMouseLeave={() => setDestaque(null)}
            onFocus={(evento) => setDestaque(idDoCard(evento))}
            onBlur={() => setDestaque(null)}
          >
            {ordenados.map((imovel) => (
              <Item
                key={imovel.id}
                imovel={imovel}
                oculto={!visiveis.has(imovel.id)}
                atual={imovel.id === selecionado}
                prioridade={imovel.id === primeiro}
              />
            ))}
          </ul>
        </Gaveta>
      </div>
      <p className="vt-atrib">{textos.atribuicao}</p>
      {painel && (
        <Suspense fallback={null}>
          <Filtros
            imoveis={imoveis}
            filtros={filtros}
            total={visiveis.size}
            onFiltros={onFiltros}
            onFechar={() => setPainel(false)}
          />
        </Suspense>
      )}
      {children}
    </main>
  );
}
