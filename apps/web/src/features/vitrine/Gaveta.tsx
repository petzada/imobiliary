// Gaveta de baixo do celular, com a marcação e o CSS do `BottomSheet` do `@imobiliary/ui`
// (`ui-sheet`), em versão enxuta: o componente completo (arrasto que acompanha o dedo) custa
// 1,3 KB do JS inicial da vitrine, que não tem essa folga (§9.7). Aqui a alça é um botão (toque,
// Enter, setas) e deslizar para cima ou para baixo muda de altura ao soltar.
import {
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';

export type Altura = 'peek' | 'half' | 'full';
/** Fração da tela em cada altura: as do `SHEET_SNAPS` do `@imobiliary/ui`. */
export const ALTURAS: Record<Altura, number> = { peek: 0.25, half: 0.6, full: 0.95 };
const ORDEM: Altura[] = ['peek', 'half', 'full'];
const DESLIZE_PX = 24;
/** Um pouco mais que a transição da folha (--duration-slow). */
const ASSENTA_MS = 360;

export interface GavetaProps {
  /** Nome acessível da região, como "Imóveis". */
  label: string;
  altura: Altura;
  onAltura: (altura: Altura) => void;
  /** Fica sempre visível ao lado da alça. */
  header?: ReactNode;
  children: ReactNode;
  textos: { ampliar: string; reduzir: string };
}

export function Gaveta({ label, altura, onAltura, header, children, textos }: GavetaProps) {
  const inicio = useRef<number | null>(null);
  // Ao recolher, o conteúdo só encolhe depois do deslize, para não aparecer um vão.
  const [assentada, setAssentada] = useState(altura);
  useEffect(() => {
    const espera = setTimeout(() => setAssentada(altura), ASSENTA_MS);
    return () => clearTimeout(espera);
  }, [altura]);
  const deslizou = useRef(false);
  const passo = (delta: number) =>
    onAltura(ORDEM[Math.min(2, Math.max(0, ORDEM.indexOf(altura) + delta))]!);
  const soltar = (evento: PointerEvent) => {
    const delta = evento.clientY - (inicio.current ?? evento.clientY);
    inicio.current = null;
    deslizou.current = Math.abs(delta) >= DESLIZE_PX;
    if (deslizou.current) passo(delta < 0 ? 1 : -1);
  };
  return (
    <section
      className="ui-sheet"
      aria-label={label}
      data-snap={altura}
      style={
        {
          '--sheet-visible': `${ALTURAS[altura] * 100}dvh`,
          '--sheet-view': `${Math.max(ALTURAS[altura], ALTURAS[assentada]) * 100}dvh`,
        } as CSSProperties
      }
    >
      <div className="ui-sheet-view">
        <div
          className="ui-sheet-grip"
          onPointerDown={(evento) => (inicio.current = evento.clientY)}
          onPointerUp={soltar}
          onPointerCancel={() => (inicio.current = null)}
        >
          <button
            type="button"
            className="ui-sheet-handle"
            aria-label={altura === 'full' ? textos.reduzir : textos.ampliar}
            // O toque que termina um deslize não conta como clique.
            onClick={() => deslizou.current || passo(altura === 'full' ? -1 : 1)}
            onKeyDown={(evento) => {
              const delta = { ArrowUp: 1, ArrowDown: -1 }[evento.key];
              if (delta) passo(delta);
            }}
          >
            <span className="ui-sheet-bar" aria-hidden="true" />
          </button>
          {header}
        </div>
        <div className="ui-sheet-body" tabIndex={0}>
          {children}
        </div>
      </div>
    </section>
  );
}
