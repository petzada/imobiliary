import type { ComponentProps, CSSProperties } from 'react';

/** Contêiner branco de conteúdo, raio 12 px e sombra curta. */
export function Card({ className, ...props }: ComponentProps<'div'>) {
  return <div className={['ui-card', className].filter(Boolean).join(' ')} {...props} />;
}

const TAG_LABEL = { venda: 'Venda', locacao: 'Locação' } as const;

/** Etiqueta com ponto: venda em preto, locação em Evergreen. O texto carrega o significado. */
export function Tag({ kind }: { kind: keyof typeof TAG_LABEL }) {
  return (
    <span className="ui-tag" data-kind={kind}>
      <span className="ui-tag-dot" aria-hidden="true" />
      {TAG_LABEL[kind]}
    </span>
  );
}

export type SkeletonProps = {
  width?: CSSProperties['width'];
  height?: CSSProperties['height'];
  /** `text`: linha de texto. `block`: imagem ou card. */
  shape?: 'text' | 'block';
};

/** Lugar reservado enquanto o conteúdo carrega. Decorativo: anuncie o carregamento no contêiner. */
export function Skeleton({ width, height, shape = 'text' }: SkeletonProps) {
  return (
    <span className="ui-skeleton" data-shape={shape} aria-hidden="true" style={{ width, height }} />
  );
}

export function Spinner({ label = 'Carregando' }: { label?: string }) {
  return (
    <span className="ui-spinner" role="status" aria-label={label}>
      <span className="ui-spinner-ring" aria-hidden="true" />
    </span>
  );
}
