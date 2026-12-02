import { useEffect } from 'react';

import { sincronizarAvisos } from './avisos';
import { registrarServiceWorker } from './instalacao';

/** No layout do painel. `naVitrine`: host de uma organização, onde nada é registrado. */
export function usePwa({ naVitrine, userId }: { naVitrine: boolean; userId: string | null }) {
  useEffect(() => {
    if (naVitrine) return;
    void registrarServiceWorker().then(() =>
      // Uma falha aqui não é da tela aberta; o início mostra o estado e o erro.
      userId ? sincronizarAvisos().catch(() => undefined) : undefined,
    );
  }, [naVitrine, userId]);
}
