// Turnstile na tela. Sem chave (modo local), nada é carregado de fora e vai um valor fixo, que
// só o verificador falso aceita.
import { useCallback, useRef } from 'react';

interface TurnstileApi {
  render(el: HTMLElement, opcoes: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let carga: Promise<TurnstileApi> | undefined;

function carregar() {
  carga ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => resolve(window.turnstile!);
    script.onerror = () => {
      carga = undefined;
      script.remove();
      reject(new Error('Turnstile indisponível'));
    };
    document.head.appendChild(script);
  });
  return carga;
}

export function useCaptcha(siteKey: string | null) {
  const token = useRef('');
  const widget = useRef<string | undefined>(undefined);

  const montar = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el || !siteKey) return;
      let ativo = true;
      carregar().then(
        (api) => {
          if (!ativo) return;
          widget.current = api.render(el, {
            sitekey: siteKey,
            language: 'pt-br',
            appearance: 'interaction-only',
            callback: (valor: string) => (token.current = valor),
            'expired-callback': () => (token.current = ''),
          });
        },
        // Sem o script, o envio falha no servidor e a tela mostra o erro.
        () => undefined,
      );
      return () => {
        ativo = false;
        if (widget.current) window.turnstile?.remove(widget.current);
        widget.current = undefined;
        token.current = '';
      };
    },
    [siteKey],
  );

  return {
    campo: siteKey ? <div ref={montar} /> : null,
    opcoes: () => ({ headers: { 'x-captcha-response': siteKey ? token.current : 'local' } }),
    /** Cada resposta do Turnstile vale um envio. */
    renovar: () => {
      token.current = '';
      if (widget.current) window.turnstile?.reset(widget.current);
    },
  };
}
