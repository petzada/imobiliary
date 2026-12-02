import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import {
  clamp,
  createVelocityTracker,
  resolveSheetSnap,
  SHEET_SNAPS,
  stepSnap,
  type SheetSnap,
} from './gestures';

export type BottomSheetProps = {
  /** Nome acessível da região, como "Imóveis" ou "Ficha do imóvel". */
  label: string;
  /** Altura: `peek` 25%, `half` 60%, `full` 95% da tela. */
  snap: SheetSnap;
  onSnapChange: (snap: SheetSnap) => void;
  /** Fica sempre visível ao lado da alça (título, fechar). */
  header?: ReactNode;
  children: ReactNode;
};

const DRAG_START = 4;
/** Um pouco mais que --duration-slow. */
const SETTLE_MS = 360;
const INTERACTIVE = 'button, a, input, select, textarea, [role="button"]';

/**
 * Folha inferior do celular. Não é modal: o mapa acima continua utilizável.
 * Arraste pela alça ou pelo cabeçalho; a alça também é um botão (toque, Enter, setas),
 * para que nenhuma altura dependa do gesto.
 */
export function BottomSheet({ label, snap, onSnapChange, header, children }: BottomSheetProps) {
  const sheet = useRef<HTMLElement>(null);
  const drag = useRef<{
    startY: number;
    startOffset: number;
    offset: number;
    moved: boolean;
    velocity: ReturnType<typeof createVelocityTracker>;
  } | null>(null);
  const frame = useRef(0);
  const [dragging, setDragging] = useState(false);
  // Ao recolher, o conteúdo só encolhe depois do deslize, para não aparecer um vão.
  const [settled, setSettled] = useState(snap);
  useEffect(() => {
    const animated = window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches;
    const timer = setTimeout(() => setSettled(snap), animated ? SETTLE_MS : 0);
    return () => clearTimeout(timer);
  }, [snap]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const visible = Math.max(SHEET_SNAPS[snap], SHEET_SNAPS[settled]);
  const isInteractive = (target: EventTarget) =>
    target instanceof Element &&
    target.closest(INTERACTIVE) !== null &&
    target.closest('.ui-sheet-handle') === null;

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!sheet.current || isInteractive(event.target) || event.button > 0) return;
    const startOffset = sheet.current.offsetHeight - SHEET_SNAPS[snap] * window.innerHeight;
    const velocity = createVelocityTracker();
    velocity.add(event.clientY, event.timeStamp);
    drag.current = {
      startY: event.clientY,
      startOffset,
      offset: startOffset,
      moved: false,
      velocity,
    };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const state = drag.current;
    const element = sheet.current;
    if (!state || !element) return;
    const delta = event.clientY - state.startY;
    if (!state.moved) {
      if (Math.abs(delta) < DRAG_START) return;
      state.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(true);
    }
    state.velocity.add(event.clientY, event.timeStamp);
    const lowest = element.offsetHeight - SHEET_SNAPS.peek * window.innerHeight;
    state.offset = clamp(state.startOffset + delta, 0, lowest);
    // Só `transform`, uma vez por quadro: o arrasto não passa por layout nem pelo React.
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      element.style.transform = `translate3d(0, ${state.offset}px, 0)`;
    });
  }

  function onPointerEnd() {
    const state = drag.current;
    const element = sheet.current;
    if (!state?.moved || !element) {
      drag.current = null;
      return;
    }
    cancelAnimationFrame(frame.current);
    const next = resolveSheetSnap(
      element.offsetHeight - state.offset,
      state.velocity.get(),
      window.innerHeight,
      snap,
    );
    element.style.transform = `translate3d(0, ${state.offset}px, 0)`;
    setDragging(false);
    // No quadro seguinte a transição já está ligada e anima até a altura escolhida.
    frame.current = requestAnimationFrame(() => {
      element.style.transform = '';
      drag.current = null;
    });
    if (next !== snap) onSnapChange(next);
  }

  function onClick(event: MouseEvent<HTMLDivElement>) {
    if (drag.current?.moved || isInteractive(event.target)) return;
    onSnapChange(snap === 'full' ? 'half' : stepSnap(snap, 1));
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const next = { ArrowUp: stepSnap(snap, 1), ArrowDown: stepSnap(snap, -1) }[event.key];
    const target = next ?? { Home: 'peek' as const, End: 'full' as const }[event.key];
    if (!target) return;
    event.preventDefault();
    if (target !== snap) onSnapChange(target);
  }

  return (
    <section
      ref={sheet}
      className="ui-sheet"
      aria-label={label}
      data-snap={snap}
      data-dragging={dragging || undefined}
      style={
        {
          '--sheet-visible': `${SHEET_SNAPS[snap] * 100}dvh`,
          '--sheet-view': `${visible * 100}dvh`,
        } as CSSProperties
      }
    >
      <div className="ui-sheet-view">
        <div
          className="ui-sheet-grip"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onClick={onClick}
        >
          <button
            type="button"
            className="ui-sheet-handle"
            aria-label={snap === 'full' ? 'Reduzir painel' : 'Ampliar painel'}
            onKeyDown={onKeyDown}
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
