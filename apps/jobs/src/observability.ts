// Erros dos consumidores e do cron para o rastreador, com `org_id` (RNF-50).
import {
  createErrorTracker,
  type ErrorTracker,
  type ObservabilityEnv,
} from '@imobiliary/observability';
import type { QueueMessage } from '@imobiliary/shared/contracts';

export const errorTracker = (env: Env): ErrorTracker =>
  createErrorTracker(env as unknown as ObservabilityEnv);

/** A organização da mensagem, quando o evento tem uma. */
export function orgIdOf({ dados }: QueueMessage): string | undefined {
  const data = dados as { orgId?: string; destinatario?: { orgId?: string } };
  return data.orgId ?? data.destinatario?.orgId;
}
