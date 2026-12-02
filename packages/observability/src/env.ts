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
  /**
   * Prazo de cada envio, em ms. Padrão: 2000; ao estourar, o envio é abandonado e o evento se
   * perde. Os testes do Worker construído dão folga, para a máquina carregada não perder o envio.
   */
  TELEMETRY_TIMEOUT_MS?: string;
}

export interface TransportOptions {
  fetch?: typeof fetch;
  /** A telemetria nunca segura o trabalho por mais que isto. */
  timeoutMs?: number;
}

/** O prazo configurado no ambiente; as opções de quem chama têm prioridade. */
export function transportOptions(
  env: ObservabilityEnv,
  options: TransportOptions,
): TransportOptions {
  const timeoutMs = Number(env.TELEMETRY_TIMEOUT_MS);
  return { ...(timeoutMs > 0 && { timeoutMs }), ...options };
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
