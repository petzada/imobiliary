// `GET /api/v1/feeds/vrsync/{token}.xml`. O token é a credencial: nunca vai para log nem erro.
import '@tanstack/react-start/server-only';
import { createDatabase } from '@imobiliary/db';
import { log } from '@imobiliary/observability';
import { apiError, type ErrorCode, ERRORS, HTTP_ENDPOINTS } from '@imobiliary/shared/contracts';
import { env } from 'cloudflare:workers';
import { Client } from 'pg';
import { captureError, orgTags } from '../observability/report';
import type { TenantContext } from '../tenant/resolve';
import { readPublicFeed } from './feed';

const refuse = (code: ErrorCode, headers: Record<string, string> = {}) =>
  Response.json(apiError(code), {
    status: ERRORS[code].status,
    headers: { 'cache-control': 'no-store', ...headers },
  });

async function read(token: string, hostOrgId: string | undefined) {
  const client = new Client({
    connectionString: env.HYPERDRIVE.connectionString,
    connectionTimeoutMillis: 10_000,
    query_timeout: 30_000,
  });
  await client.connect();
  try {
    return await readPublicFeed(createDatabase(client), token, { hostOrgId });
  } finally {
    await client.end();
  }
}

export async function vrsyncFeedHandler({
  params,
  context,
}: {
  params: unknown;
  context: TenantContext;
}): Promise<Response> {
  // Token malformado e token desconhecido respondem igual.
  const parsed = HTTP_ENDPOINTS.vrsyncFeed.params.safeParse(params);
  if (!parsed.success) return refuse('nao_encontrado');
  try {
    const feed = await read(parsed.data.token, context.org?.orgId);
    if (!feed) return refuse('nao_encontrado');
    return new Response(feed.xml, {
      headers: {
        'content-type': HTTP_ENDPOINTS.vrsyncFeed.contentType,
        // Cache curto e só do próprio cliente: nada compartilhado guarda o XML.
        'cache-control': 'private, max-age=60',
        'x-content-type-options': 'nosniff',
        'x-robots-tag': 'noindex',
      },
    });
  } catch (error) {
    // Nunca um feed vazio por falha: o portal tiraria todos os anúncios do ar.
    log.error({
      outcome: 'feed-failed',
      error: error instanceof Error ? error.name : typeof error,
    });
    captureError(error, { ...orgTags(context), origem: 'feed' });
    return refuse('servico_indisponivel', { 'retry-after': '300' });
  }
}
