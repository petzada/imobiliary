// Estrutura da vitrine sobre o mapa (E07-01, PRD §8 T1). Cabeçalho e lista saem no HTML do
// servidor; o mapa entra depois, por cima, sem empurrar nada (§8.1 item 1).
import type { ListingCard } from '@imobiliary/shared/contracts';
import { BottomSheet, type SheetSnap } from '@imobiliary/ui';
import { lazy, type ReactNode, Suspense, useEffect, useState } from 'react';
import { Cabecalho } from './Cabecalho';
import { Cartao } from './Cartao';
import { textos } from './textos';
import type { VitrineHeader } from './tipos';

// Tudo o que é do mapa (casca do MapView, controles e ícones) fica fora do JS inicial (§9.7).
const Mapa = lazy(() => import('./Mapa'));

/** `null` = ainda conferindo; texto = o mapa não entra e a lista segue sozinha (RF-07). */
type SemMapa = keyof Pick<typeof textos.mapa, 'semSuporte' | 'indisponivel'>;

const LOCAL = /(^|\.)localhost$|^127\.0\.0\.1$/;
const origemDosTiles = (): string =>
  (import.meta.env.VITE_TILES_URL as string | undefined) ??
  (LOCAL.test(location.hostname) ? 'http://127.0.0.1:8788' : 'https://tiles.imobiliary.com.br');

export interface VitrineProps {
  cabecalho: VitrineHeader;
  imoveis: ListingCard[];
  /** Ficha do imóvel aberto (E07-03). */
  children?: ReactNode;
}

export function Vitrine({ cabecalho, imoveis, children }: VitrineProps) {
  // No celular a lista é a gaveta de baixo; no desktop, o CSS a mantém como painel à esquerda.
  const [gaveta, setGaveta] = useState<SheetSnap>('peek');
  const [tiles, setTiles] = useState<string | null>(null);
  const [semMapa, setSemMapa] = useState<SemMapa | null>(null);

  // Sem o manifesto dos tiles não há o que desenhar: o código do mapa nem é baixado.
  useEffect(() => {
    const origem = origemDosTiles();
    const pedido = new AbortController();
    fetch(`${origem}/coverage.json`, { signal: pedido.signal })
      .then((resposta) => (resposta.ok ? setTiles(origem) : setSemMapa('indisponivel')))
      .catch(() => pedido.signal.aborted || setSemMapa('indisponivel'));
    return () => pedido.abort();
  }, []);

  return (
    <main className="vt" data-tela="vitrine" data-gaveta={gaveta}>
      <div className="vt-mapa">
        {tiles && !semMapa && (
          <Suspense fallback={null}>
            <Mapa tilesUrl={tiles} imoveis={imoveis} gaveta={gaveta} onSemMapa={setSemMapa} />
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
        <BottomSheet
          label={textos.imoveis}
          snap={gaveta}
          onSnapChange={setGaveta}
          header={<h2 className="vt-lista-titulo">{textos.contagem(imoveis.length)}</h2>}
        >
          {imoveis.length ? (
            // Com a gaveta recolhida a lista rola de lado: o foco permite rolar pelo teclado.
            <ul className="vt-lista" tabIndex={0}>
              {imoveis.map((imovel, i) => (
                <li key={imovel.id}>
                  <Cartao imovel={imovel} prioridade={i === 0} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="vt-vazio">{textos.semImoveis}</p>
          )}
        </BottomSheet>
      </div>
      <p className="vt-atrib">{textos.atribuicao}</p>
      {children}
    </main>
  );
}
