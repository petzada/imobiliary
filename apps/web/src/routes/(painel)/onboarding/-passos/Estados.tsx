// Carregando e erro do onboarding, carregados sob demanda.
import { ErrorState, Skeleton } from '@imobiliary/ui';
import { useRouter } from '@tanstack/react-router';

import { Tela } from '../../-auth/Tela';
import { textosOnboarding as t } from '../-textos';

export function Carregando() {
  return (
    <Tela titulo={t.titulo}>
      <div className="onboarding-carregando" aria-busy="true">
        <span className="ui-visually-hidden" role="status">
          {t.carregando}
        </span>
        <Skeleton shape="block" width="100%" height={46} />
        <Skeleton shape="block" width="100%" height={46} />
      </div>
    </Tela>
  );
}

export function Falha() {
  const router = useRouter();
  return (
    <Tela titulo={t.titulo}>
      <ErrorState onRetry={() => void router.invalidate()} />
    </Tela>
  );
}
