import { Dialog } from 'radix-ui';
import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { chevronLeftIcon, chevronRightIcon, minusIcon, plusIcon, xIcon } from '../icons';
import { clamp, createVelocityTracker, resolveSwipe } from './gestures';
import { IconButton, useFocusReturn } from './surfaces';

export type LightboxImage = { src: string; alt: string; caption?: string };

export type LightboxProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  images: LightboxImage[];
  index: number;
  onIndexChange: (index: number) => void;
  /** Nome acessível do diálogo. */
  label?: string;
};

const MAX_ZOOM = 4;
type Point = { x: number; y: number };

/**
 * Galeria em tela cheia: setas e teclado (← → Home End), deslizar, zoom por pinça,
 * toque duplo ou botões. Contador e legenda sempre visíveis.
 */
export function Lightbox({
  open,
  onOpenChange,
  images,
  index,
  onIndexChange,
  label = 'Fotos',
}: LightboxProps) {
  const image = useRef<HTMLImageElement>(null);
  const view = useRef({ scale: 1, x: 0, y: 0 });
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef({
    start: { x: 0, y: 0 },
    origin: { x: 0, y: 0 },
    distance: 0,
    scale: 1,
    velocity: createVelocityTracker(),
  });
  const focusReturn = useFocusReturn();
  const last = images.length - 1;
  const current = images[clamp(index, 0, last)];

  function apply(next: Partial<typeof view.current>, live = false) {
    const element = image.current;
    if (!element) return;
    const scale = clamp(next.scale ?? view.current.scale, 1, MAX_ZOOM);
    // Com zoom, a foto só anda até a borda; sem zoom, só acompanha o deslize horizontal.
    const reach = ((scale - 1) * element.clientWidth) / 2;
    const reachY = ((scale - 1) * element.clientHeight) / 2;
    const x = next.x ?? view.current.x;
    const y = next.y ?? view.current.y;
    view.current = {
      scale,
      x: scale > 1 ? clamp(x, -reach, reach) : x,
      y: scale > 1 ? clamp(y, -reachY, reachY) : 0,
    };
    element.toggleAttribute('data-gesture', live);
    element.style.transform = `translate3d(${view.current.x}px, ${view.current.y}px, 0) scale(${view.current.scale})`;
  }
  const go = (target: number) => {
    const next = clamp(target, 0, last);
    if (next !== index) onIndexChange(next);
  };
  useEffect(() => apply({ scale: 1, x: 0, y: 0 }), [index, open]);

  function onKeyDown(event: KeyboardEvent) {
    const target = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: last }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    go(target);
  }

  const spread = () => {
    const [a, b] = [...pointers.current.values()] as [Point, Point];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const velocity = createVelocityTracker();
    velocity.add(event.clientX, event.timeStamp);
    gesture.current = {
      start: { x: event.clientX, y: event.clientY },
      origin: { x: view.current.x, y: view.current.y },
      distance: pointers.current.size === 2 ? spread() : 0,
      scale: view.current.scale,
      velocity,
    };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const { start, origin, distance, scale, velocity } = gesture.current;
    if (pointers.current.size === 2 && distance > 0) {
      apply({ scale: (scale * spread()) / distance }, true);
    } else if (pointers.current.size === 1) {
      velocity.add(event.clientX, event.timeStamp);
      apply({ x: origin.x + event.clientX - start.x, y: origin.y + event.clientY - start.y }, true);
    }
  }

  function onPointerEnd(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId)) return;
    const { start, velocity, distance } = gesture.current;
    if (pointers.current.size > 0 || distance > 0 || view.current.scale > 1) {
      // Fim de pinça ou de arrasto com zoom: fica onde está (zoom quase 1 volta ao centro).
      apply(view.current.scale < 1.05 ? { scale: 1, x: 0, y: 0 } : {});
      gesture.current.distance = 0;
      return;
    }
    const width = event.currentTarget.clientWidth || window.innerWidth;
    const step = resolveSwipe(event.clientX - start.x, velocity.get(), width);
    apply({ x: 0 });
    if (step !== 0) go(index + step);
  }

  const zoom = (factor: number) => apply({ scale: view.current.scale * factor });

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Content
          className="ui-lightbox"
          aria-describedby={undefined}
          onKeyDown={onKeyDown}
          {...focusReturn}
        >
          <Dialog.Title className="ui-visually-hidden">{label}</Dialog.Title>
          <div className="ui-lightbox-bar">
            <p className="ui-lightbox-count ui-num" aria-live="polite">
              <span aria-hidden="true">
                {index + 1} / {images.length}
              </span>
              <span className="ui-visually-hidden">
                Foto {index + 1} de {images.length}
              </span>
            </p>
            <IconButton icon={minusIcon} label="Afastar" onClick={() => zoom(0.5)} />
            <IconButton icon={plusIcon} label="Aproximar" onClick={() => zoom(2)} />
            <Dialog.Close asChild>
              <IconButton icon={xIcon} label="Fechar" />
            </Dialog.Close>
          </div>
          <div
            className="ui-lightbox-stage"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            onDoubleClick={() =>
              apply(view.current.scale > 1 ? { scale: 1, x: 0, y: 0 } : { scale: 2 })
            }
          >
            {current && (
              <img
                ref={image}
                key={current.src}
                className="ui-lightbox-image"
                src={current.src}
                alt={current.alt}
                draggable={false}
              />
            )}
          </div>
          <div className="ui-lightbox-bar">
            <IconButton
              icon={chevronLeftIcon}
              label="Foto anterior"
              aria-disabled={index <= 0}
              onClick={() => go(index - 1)}
            />
            <p className="ui-lightbox-caption">{current?.caption}</p>
            <IconButton
              icon={chevronRightIcon}
              label="Próxima foto"
              aria-disabled={index >= last}
              onClick={() => go(index + 1)}
            />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
