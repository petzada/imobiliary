// Eventos de uso ligados ao ambiente do Worker (E07-10): banco, PostHog e rastreador de erros.
import '@tanstack/react-start/server-only';
import { recordUsage, withOrg } from '@imobiliary/db';
import { createAnalytics, log } from '@imobiliary/observability';
import { ApiException } from '@imobiliary/shared/contracts';
import { waitUntil } from 'cloudflare:workers';
import { captureError, observabilityEnv, orgTags } from '../observability/report';
import { stubsEnabled } from '../stubs/gate';
import { isDemoHost } from '../stubs/tenant';
import type { TenantContext } from '../tenant/resolve';
import { createUsageLimiter, handleUsageEvent, type UsageDeps } from './events';
import { http, withDatabase } from './respond';

const allow = createUsageLimiter();

const recorder =
  (context: TenantContext): UsageDeps['record'] =>
  async ({ orgId }, { tipo, listingId }) => {
    try {
      return await withDatabase((db) =>
        withOrg(db, { orgId }, (tx) => recordUsage(tx, { evento: tipo, listingId })),
      );
    } catch (error) {
      // Como na leitura: a vitrine de demonstração funciona sem banco; o evento só vai à análise.
      if (stubsEnabled() && isDemoHost(context.host)) return true;
      // Só o tipo no log: a mensagem do `pg` pode trazer a string de conexão.
      const name = error instanceof Error ? error.name : typeof error;
      log.error({ outcome: 'usage-write-failed', error: name });
      captureError(error, { ...orgTags(context), origem: 'eventos' });
      throw new ApiException('servico_indisponivel');
    }
  };

export const usageEventHandler = ({
  request,
  context,
}: {
  request: Request;
  context: TenantContext;
}) =>
  http(() =>
    handleUsageEvent(request, {
      context,
      record: recorder(context),
      analytics: createAnalytics(observabilityEnv()),
      defer: waitUntil,
      allow,
    }),
  );
