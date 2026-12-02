import { Children, useEffect, useRef, useState, type ReactNode } from 'react';
import { chevronLeftIcon, chevronRightIcon } from '../icons';
import { IconButton } from './surfaces';

export type CarouselProps = {
  /** Nome acessível, como "Imóveis" ou "Fotos". */
  label: string;
  /** Cada filho vira um item. */
  children: ReactNode;
};

/**
 * Fila horizontal com rolagem nativa (inércia do sistema) e encaixe por item.
 * A faixa recebe foco e rola pelas setas do teclado; os botões aparecem onde há mouse.
 * Na ponta, o botão fica apagado mas continua focável, para o foco não se perder.
 */
export function Carousel({ label, children }: CarouselProps) {
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  useEffect(() => {
    const element = track.current;
    if (!element) return;
    const update = () => {
      const max = element.scrollWidth - element.clientWidth;
      const start = element.scrollLeft <= 1;
      const end = element.scrollLeft >= max - 1;
      setEdges((old) => (old.start === start && old.end === end ? old : { start, end }));
    };
    update();
    element.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => {
      element.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, [children]);

  const page = (direction: 1 | -1) => {
    const element = track.current;
    element?.scrollBy({ left: direction * element.clientWidth * 0.9 });
  };

  return (
    <div className="ui-carousel">
      <div ref={track} className="ui-carousel-track" role="region" aria-label={label} tabIndex={0}>
        <ul className="ui-carousel-list">
          {Children.map(children, (child) => (
            <li className="ui-carousel-item">{child}</li>
          ))}
        </ul>
      </div>
      <IconButton
        className="ui-carousel-prev"
        icon={chevronLeftIcon}
        label="Anterior"
        aria-disabled={edges.start}
        hidden={edges.start && edges.end}
        onClick={() => page(-1)}
      />
      <IconButton
        className="ui-carousel-next"
        icon={chevronRightIcon}
        label="Próximo"
        aria-disabled={edges.end}
        hidden={edges.start && edges.end}
        onClick={() => page(1)}
      />
    </div>
  );
}
