import { useState } from 'react';

import { isApiFailure } from '../../../api-error';
import { SEM_CONEXAO } from '../-auth/textos';

/** Chama uma server function sem sair da tela; `true` quando deu certo. */
export function useAcao() {
  const [erro, setErro] = useState<string>();
  const [enviando, setEnviando] = useState(false);

  async function executar(pedido: () => Promise<unknown>): Promise<boolean> {
    setErro(undefined);
    setEnviando(true);
    try {
      await pedido();
      return true;
    } catch (falha) {
      setErro(isApiFailure(falha) ? falha.body.message : SEM_CONEXAO);
      return false;
    } finally {
      setEnviando(false);
    }
  }

  return { erro, enviando, executar };
}
