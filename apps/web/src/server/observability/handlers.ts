// Rotas de observabilidade, ligadas ao ambiente do Worker.
import '@tanstack/react-start/server-only';
import { createAnalytics, createErrorTracker } from '@imobiliary/observability';
import { env, waitUntil } from 'cloudflare:workers';
import { identifyPanelUser } from './identity';
import { observabilityEnv } from './report';
import { createLimiter, handleTelemetry, type TelemetryDeps } from './telemetry';

const allow = createLimiter({ pagina: 1200, erro: 60 });

interface Incoming {
  request: Request;
  context?: TelemetryDeps['context'];
}

export const receiveTelemetry = ({ request, context }: Incoming) =>
  handleTelemetry(request, {
    context: context ?? {},
    analytics: createAnalytics(observabilityEnv()),
    tracker: createErrorTracker(observabilityEnv()),
    identify: identifyPanelUser,
    defer: waitUntil,
    allow,
  });

/**
 * Prova de que o erro chega ao Sentry com `org_id`, no primeiro deploy e nos testes. Só existe
 * com `ERRO_FORCADO=on`; o texto leva dados fictícios para conferir a redação.
 */
export function forcedError(): Response {
  if ((env as { ERRO_FORCADO?: string }).ERRO_FORCADO !== 'on') {
    return new Response(null, { status: 404 });
  }
  throw new Error('Erro forçado: contato@exemplo.test em -23.663912, -46.532087');
}
