import { createAuthClient } from 'better-auth/client';
import { magicLinkClient, twoFactorClient } from 'better-auth/client/plugins';
import { useState } from 'react';

import { mensagemDeErro, SEM_CONEXAO } from './textos';

export const authClient = createAuthClient({ plugins: [magicLinkClient(), twoFactorClient()] });

export type ErroDoServidor = { status: number; code?: string | undefined };
export type Resposta<T> = { data: T; error: null } | { data: null; error: ErroDoServidor };

/** Estado de um formulário que fala com o servidor: espera, erro e falta de rede. */
export function useEnvio() {
  const [erro, setErro] = useState<string>();
  const [enviando, setEnviando] = useState(false);

  async function enviar<T>(
    pedido: () => Promise<Resposta<T>>,
    aoDarCerto: (dados: T) => void,
    aoFalhar?: (erro: ErroDoServidor) => boolean,
  ) {
    setErro(undefined);
    setEnviando(true);
    try {
      const resposta = await pedido();
      if (!resposta.error) aoDarCerto(resposta.data);
      else if (!aoFalhar?.(resposta.error)) setErro(mensagemDeErro(resposta.error));
    } catch {
      setErro(SEM_CONEXAO);
    } finally {
      setEnviando(false);
    }
  }

  return { erro, enviando, enviar };
}
