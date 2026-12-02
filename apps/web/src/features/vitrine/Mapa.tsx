// O mapa da vitrine e seus controles. Só entra por `import()`, depois do HTML (PRD §9.7, §9.9).
// Norte, zoom, escala e coordenada sob o cursor são do E05-07: este arquivo só reserva o lugar.
import { type CameraPadding, MapView, type MapViewRef } from '@imobiliary/map';
import type { Filters, ListingCard } from '@imobiliary/shared/contracts';
import { IconButton, maximizeIcon } from '@imobiliary/ui';
import { useRef, useState, useSyncExternalStore } from 'react';
import { type Altura, ALTURAS } from './Gaveta';
import { textos } from './textos';

/** As mesmas medidas do `vitrine.css`. */
const CELULAR = '(max-width: 767px)';
const PAINEL_LARGO = '(min-width: 1024px)';
const MARGEM = 12;

const consulta = (media: string) => (aviso: () => void) => {
  const lista = matchMedia(media);
  lista.addEventListener('change', aviso);
  return () => lista.removeEventListener('change', aviso);
};
const useMedia = (media: string) =>
  useSyncExternalStore(consulta(media), () => matchMedia(media).matches);

export interface MapaProps {
  tilesUrl: string;
  imoveis: ListingCard[];
  /** Quem não passa fica esmaecido no mapa (RF-20). */
  filtros: Filters;
  selecionado: string | null;
  /** Imóvel sob o cursor ou com o foco, na lista ou no mapa. */
  destaque: string | null;
  /** Altura da gaveta no celular: a câmera não põe o alvo embaixo dela. */
  gaveta: Altura;
  onSelecionar: (id: string | null) => void;
  onDestaque: (id: string | null) => void;
  onSemMapa: (motivo: 'semSuporte' | 'indisponivel') => void;
}

export default function Mapa(props: MapaProps) {
  const { tilesUrl, imoveis, filtros, selecionado, destaque, gaveta } = props;
  const mapa = useRef<MapViewRef>(null);
  const [plano, setPlano] = useState(false);
  const celular = useMedia(CELULAR);
  const largo = useMedia(PAINEL_LARGO);
  // O que o cabeçalho e a lista cobrem: voo e enquadramento desviam (E05-05).
  const coberto: CameraPadding = celular
    ? {
        top: 76,
        bottom: Math.round(ALTURAS[gaveta === 'full' ? 'half' : gaveta] * innerHeight),
      }
    : { left: (largo ? 380 : 320) + 2 * MARGEM };

  return (
    <>
      <MapView
        ref={mapa}
        mode="vitrine"
        tilesUrl={tilesUrl}
        listings={imoveis}
        filters={filtros}
        selectedId={selecionado}
        hoveredId={destaque}
        quality={plano ? '2d' : undefined}
        cameraPadding={coberto}
        // Marca lida pelo laboratório de performance (tests/mapa).
        onReady={() => Object.assign(window, { __mapReady: true })}
        onSelect={props.onSelecionar}
        onHover={props.onDestaque}
        onUnsupported={(motivo) =>
          props.onSemMapa(motivo === 'sem_webgl2' ? 'semSuporte' : 'indisponivel')
        }
        onCoverage={({ cobertos, base2d }) => {
          if (!cobertos.length && !base2d) props.onSemMapa('indisponivel');
        }}
      />
      <div className="vt-controles" role="group" aria-label={textos.mapa.grupo}>
        <button
          type="button"
          className="ui-icon-button vt-plano"
          aria-pressed={plano}
          onClick={() => setPlano(!plano)}
        >
          {textos.mapa.plano}
        </button>
        <IconButton
          icon={maximizeIcon}
          label={textos.mapa.enquadrar}
          onClick={() => mapa.current?.fitPortfolio()}
        />
      </div>
    </>
  );
}
