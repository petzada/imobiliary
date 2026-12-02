// Resposta da vitrine: cache de edge, banco pelo caminho público e, só nas organizações de
// demonstração do middleware, o stub.
import '@tanstack/react-start/server-only';
import { createDatabase, type Database } from '@imobiliary/db';
import { log } from '@imobiliary/observability';
import {
  ApiException,
  Id,
  parseFilters,
  parseInput,
  serializeFilters,
} from '@imobiliary/shared/contracts';
import { getRequest } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { Client } from 'pg';
import { BASE_DOMAINS, classifyHost } from '../../tenant/host';
import { captureError, orgTags } from '../observability/report';
import { publicStub, vitrineHeaderStub } from '../stubs/fn';
import { stubsEnabled } from '../stubs/gate';
import { isDemoHost } from '../stubs/tenant';
import type { TenantContext } from '../tenant/resolve';
import {
  carriesIdentity,
  type EdgeCache,
  readCache,
  visitorResponse,
  writeCache,
} from './edge-cache';
import { type Read, readHeader, readListing, readPortfolio, type VitrineHost } from './queries';
import { contentTypeOf, type Resource, resourceFromUrl, resourceKey } from './resources';

export async function withDatabase<T>(run: (db: Database) => Promise<T>): Promise<T> {
  const client = new Client({
    connectionString: env.HYPERDRIVE.connectionString,
    connectionTimeoutMillis: 10_000,
    query_timeout: 10_000,
  });
  await client.connect();
  try {
    return await run(createDatabase(client));
  } finally {
    await client.end();
  }
}

function vitrineHost(host: string): VitrineHost {
  const target = classifyHost(host);
  const baseDomain = target.tipo === 'subdominio' ? target.dominioBase : BASE_DOMAINS[0];
  return { host, baseDomain };
}

const query = (
  db: Database,
  target: VitrineHost,
  resource: Resource,
): Promise<Read<unknown> | null> =>
  resource.tipo === 'cabecalho'
    ? readHeader(db, target)
    : resource.tipo === 'carteira'
      ? readPortfolio(db, target, resource.filtros)
      : readListing(db, target, resource.id);

const stub = (resource: Resource): unknown =>
  resource.tipo === 'cabecalho'
    ? vitrineHeaderStub()
    : resource.tipo === 'carteira'
      ? publicStub('vitrineListings', { query: serializeFilters(resource.filtros) })
      : publicStub('listing', { params: { id: resource.id } });

/** `orgId: null` = demonstração, que não é cacheada. */
async function load(
  resource: Resource,
  tenant: TenantContext,
): Promise<{ orgId: string | null; body: unknown }> {
  // Como no middleware: o banco vale primeiro; sem a organização nele (ou sem banco), o stub.
  const demo = stubsEnabled() && isDemoHost(tenant.host);
  let found: Read<unknown> | null = null;
  try {
    found = await withDatabase((db) => query(db, vitrineHost(tenant.host), resource));
  } catch (error) {
    if (!demo) {
      // Só o tipo no log: a mensagem do `pg` pode trazer a string de conexão.
      const name = error instanceof Error ? error.name : typeof error;
      log.error({ outcome: 'vitrine-read-failed', error: name });
      captureError(error, { ...orgTags(tenant), origem: 'vitrine' });
      throw new ApiException('servico_indisponivel');
    }
  }
  if (found?.body) return found;
  if (found || !demo) throw new ApiException('nao_encontrado');
  return { orgId: null, body: stub(resource) };
}

/** O `lib` DOM do app não conhece o `caches.default` dos Workers. */
const edgeCache = () => (caches as unknown as { default: EdgeCache }).default;

export async function respond(
  resource: Resource,
  tenant: TenantContext,
  request: Request,
): Promise<Response> {
  // O domínio raiz é o site de vendas: não há vitrine nele.
  if (!tenant.org) throw new ApiException('nao_encontrado');
  const shared = !carriesIdentity(request);
  const key = resourceKey(tenant.host, resource);
  if (shared) {
    const hit = await readCache(edgeCache(), key);
    if (hit) return hit;
  }
  const readAt = Date.now();
  const { orgId, body } = await load(resource, tenant);
  const content = { body: JSON.stringify(body), contentType: contentTypeOf(resource) };
  if (orgId === null) return visitorResponse(content, 'DEMO');
  if (!shared) return visitorResponse(content, 'BYPASS');
  await writeCache(edgeCache(), key, content, { orgId, readAt });
  return visitorResponse(content, 'MISS');
}

/**
 * Acerto de cache antes de saber a organização: não toca no banco. É seguro porque a chave leva o
 * host, e a entrada só nasce depois que o middleware resolveu esse host.
 */
export async function cachedResponse(request: Request): Promise<Response | null> {
  if (request.method !== 'GET' || carriesIdentity(request)) return null;
  const url = new URL(request.url);
  const resource = resourceFromUrl(url);
  if (!resource) return null;
  const target = classifyHost(request.headers.get('host') ?? url.host);
  if (target.tipo !== 'subdominio' && target.tipo !== 'dominio') return null;
  // Falha do cache não derruba a vitrine: segue para o banco.
  return readCache(edgeCache(), resourceKey(target.host, resource)).catch(() => null);
}

export async function http(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (!(error instanceof ApiException)) throw error;
    return Response.json(error.body, {
      status: error.status,
      headers: { 'cache-control': 'no-store' },
    });
  }
}

interface Handler {
  request: Request;
  context: TenantContext;
}

export const portfolioHandler = ({ request, context }: Handler) =>
  http(() => {
    const filtros = parseFilters(new URL(request.url).search);
    return respond({ tipo: 'carteira', filtros }, context, request);
  });

export const listingHandler = ({
  request,
  context,
  params,
}: Handler & { params: { id: string } }) =>
  http(() => respond({ tipo: 'imovel', id: parseInput(Id, params.id) }, context, request));

/** Para as server functions: mesma leitura e mesmo cache dos HTTP públicos. */
export async function respondJson<T>(resource: Resource, tenant: TenantContext): Promise<T> {
  // No site de vendas, `/vitrine` é a demonstração (RF-06): só existe onde os stubs estão ligados.
  if (!tenant.org && stubsEnabled()) return stub(resource) as T;
  const response = await respond(resource, tenant, getRequest());
  return response.json();
}
