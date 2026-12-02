// WhatsApp pelo WhatsMiau (D22), só com o número da plataforma. É uma API não oficial, compatível
// em parte com a Evolution API: https://whatsmiau.dev/docs. Envia só texto transacional; nada de
// conversa (D13) nem de número de corretor.
import { comoFalha, FalhaDeEnvio, falhaHttp, type NotificationChannel } from './canal';
import { type Buscar, buscarPadrao, web } from './web';

export const WHATSMIAU_URL = 'https://api.whatsmiau.dev/v2';

export interface ContaWhatsmiau {
  apiKey: string;
  /** Instância do número da plataforma. */
  instancia: string;
  baseUrl?: string;
  buscar?: Buscar;
  prazoMs?: number;
}

/** A resposta do envio não é documentada: aceita os formatos usuais e segue sem id. */
function idDaMensagem(corpo: unknown): string | undefined {
  const r = (corpo ?? {}) as { key?: { id?: unknown }; keyId?: unknown; messageId?: unknown };
  const id = r.key?.id ?? r.keyId ?? r.messageId;
  return typeof id === 'string' && id.length <= 200 ? id : undefined;
}

export function canalWhatsmiau({
  apiKey,
  instancia,
  baseUrl = WHATSMIAU_URL,
  buscar = buscarPadrao,
  prazoMs = 8000,
}: ContaWhatsmiau): NotificationChannel<'whatsapp'> {
  const url = `${baseUrl.replace(/\/+$/, '')}/message/sendText/${encodeURIComponent(instancia)}`;
  return {
    canal: 'whatsapp',
    async enviar({ telefone }, { curta }) {
      try {
        const resposta = await buscar(url, {
          method: 'POST',
          headers: { apikey: apiKey, 'content-type': 'application/json' },
          body: JSON.stringify({ number: `55${telefone}`, text: curta, linkPreview: false }),
          // A chave não segue para outro endereço.
          redirect: 'manual',
          signal: web.AbortSignal.timeout(prazoMs),
        });
        // 423: instância suspensa; volta quando for regularizada.
        if (resposta.status === 423) throw new FalhaDeEnvio('whatsmiau_423', true);
        if (!resposta.ok) throw falhaHttp('whatsmiau', resposta.status);
        const externoId = idDaMensagem(await resposta.json().catch(() => null));
        return { resultado: 'enviado', ...(externoId && { externoId }) };
      } catch (erro) {
        throw comoFalha(erro);
      }
    },
  };
}
