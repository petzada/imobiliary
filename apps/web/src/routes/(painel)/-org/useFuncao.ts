import { useState } from 'react';

import { isApiFailure } from '../../../api-error';
import { SEM_CONEXAO } from '../-auth/textos';

/** Chama uma server function que, dando certo, recarrega a página no destino. */
export function useFuncao() {
  const [erro, setErro] = useState<string>();
  const [enviando, setEnviando] = useState(false);

  async function chamar(pedido: () => Promise<unknown>, destino: string) {
    setErro(undefined);
    setEnviando(true);
    try {
      await pedido();
      // Recarga completa: nenhum dado da organização anterior sobra na memória.
      window.location.assign(destino);
    } catch (falha) {
      setErro(isApiFailure(falha) ? falha.body.message : SEM_CONEXAO);
      setEnviando(false);
    }
  }

  return { erro, enviando, chamar };
}
