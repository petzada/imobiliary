// Erros do Worker do app para o rastreador, sempre com a organização do host (RNF-50).
import '@tanstack/react-start/server-only';
import { createErrorTracker, type ObservabilityEnv, type Tags } from '@imobiliary/observability';
import { ApiException } from '@imobiliary/shared/contracts';
import { type AnyRouter, isNotFound, isRedirect } from '@tanstack/react-router';
import { getGlobalStartContext } from '@tanstack/react-start';
import { env, waitUntil } from 'cloudflare:workers';
import type { TenantContext } from '../tenant/resolve';

export const observabilityEnv = (): ObservabilityEnv => env as unknown as ObservabilityEnv;

/** `org_id` do contexto do middleware; ausente no site de vendas. */
export function orgTags(context: unknown): Tags {
  const { org, host } = (context ?? {}) as Partial<TenantContext>;
  return { org_id: org?.orgId, org_slug: org?.slug, host };
}

/** Desvio de fluxo ou resposta prevista pelo contrato: não é defeito. */
export const isExpected = (error: unknown): boolean =>
  error instanceof Response ||
  isRedirect(error) ||
  isNotFound(error) ||
  (error instanceof Error && error.name === 'AbortError') ||
  (error instanceof ApiException && (error.status < 500 || error.body.code === 'nao_implementado'));

/** O mesmo erro passa por mais de um ponto de captura: vai uma vez só. */
const captured = new WeakSet<object>();

export function captureError(error: unknown, tags: Tags): void {
  if (isExpected(error)) return;
  if (typeof error === 'object' && error !== null) {
    if (captured.has(error)) return;
    captured.add(error);
  }
  const tracker = createErrorTracker(observabilityEnv());
  waitUntil(tracker.captureException(error, { runtime: 'web', ...tags }));
}

/** Erros de loader no SSR não chegam ao middleware: viram a tela de erro da rota. */
export function captureRenderErrors(router: AnyRouter): void {
  for (const match of router.state.matches) {
    if (match.status !== 'error') continue;
    const tags = orgTags(getGlobalStartContext());
    captureError(match.error, { ...tags, origem: 'ssr', rota: match.routeId });
  }
}
