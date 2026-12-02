/**
 * Variáveis lidas do ambiente do Worker. Sem `SENTRY_DSN` ou `POSTHOG_KEY`, vale a
 * implementação local, que só escreve no console estruturado (Workers Logs).
 */
export interface ObservabilityEnv {
  SENTRY_DSN?: string;
  SENTRY_ENVIRONMENT?: string;
  SENTRY_RELEASE?: string;
  POSTHOG_KEY?: string;
  /** Região do projeto. Padrão: `https://us.i.posthog.com`. */
  POSTHOG_HOST?: string;
}

export interface TransportOptions {
  fetch?: typeof fetch;
  /** A telemetria nunca segura o trabalho por mais que isto. */
  timeoutMs?: number;
}

/** Envio sem exceções: devolve o status ou `sem-resposta`. */
export async function post(
  url: string,
  headers: Record<string, string>,
  body: string,
  { fetch: send, timeoutMs = 2000 }: TransportOptions,
): Promise<number | 'sem-resposta'> {
  try {
    const init = { method: 'POST', headers, body, signal: AbortSignal.timeout(timeoutMs) };
    // Chamado direto: o `fetch` dos Workers não pode ser invocado como método de outro objeto.
    const response = await (send ? send(url, init) : fetch(url, init));
    await response.body?.cancel();
    return response.status;
  } catch {
    return 'sem-resposta';
  }
}
