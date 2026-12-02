// Carregando e erro da fila, carregados sob demanda.
import { ErrorState, Skeleton } from '@imobiliary/ui';
import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { textosDaFila as t } from './textos';

function Moldura({ children }: { children: ReactNode }) {
  return (
    <main className="admin">
      <h1 className="ui-text-heading-sm">{t.titulo}</h1>
      {children}
    </main>
  );
}

export function Carregando() {
  return (
    <Moldura>
      <div className="admin-carregando" aria-busy="true">
        <span className="ui-visually-hidden" role="status">
          {t.carregando}
        </span>
        <Skeleton shape="block" width="100%" height={180} />
        <Skeleton shape="block" width="100%" height={180} />
      </div>
    </Moldura>
  );
}

export function Falha() {
  const router = useRouter();
  return (
    <Moldura>
      <ErrorState onRetry={() => void router.invalidate()} />
    </Moldura>
  );
}
