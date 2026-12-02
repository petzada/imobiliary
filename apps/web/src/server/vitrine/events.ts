// `POST /api/v1/events` (E07-10, RF-62, RNF-72), sem runtime: conta o evento na organização do
// host e repassa à análise de uso. Não lê cookie nem IP e não identifica o visitante (D28).
import type { Analytics } from '@imobiliary/observability';
import { ApiException, parseInput, UsageEvent } from '@imobiliary/shared/contracts';
import { normalizeHost } from '../../tenant/host';
import type { HostOrg } from '../tenant/directory';
import type { TenantContext } from '../tenant/resolve';

export interface UsageDeps {
  context: TenantContext;
  /** `false` = não contado (imóvel fora da vitrine, vitrine fora do ar ou teto do dia). */
  record: (org: HostOrg, event: UsageEvent) => Promise<boolean>;
  analytics: Analytics;
  defer: (work: Promise<unknown>) => void;
  allow: (orgId: string) => boolean;
}

const MAX_BODY = 1024;

/** Eventos por minuto em cada isolate: no total e por organização. */
export const USAGE_LIMITS = { isolate: 1200, org: 300 };

/**
 * Contém abuso sem guardar IP. O teto da organização vem antes: o excesso de uma não gasta a
 * cota das outras. O que passar daqui ainda esbarra no teto diário do banco.
 */
export function createUsageLimiter(
  limits = USAGE_LIMITS,
  windowMs = 60_000,
  now: () => number = Date.now,
): UsageDeps['allow'] {
  let start = 0;
  let total = 0;
  const orgs = new Map<string, number>();
  return (orgId) => {
    if (now() - start >= windowMs) {
      [start, total] = [now(), 0];
      orgs.clear();
    }
    const used = orgs.get(orgId) ?? 0;
    if (used >= limits.org || total >= limits.isolate) return false;
    orgs.set(orgId, used + 1);
    total += 1;
    return true;
  };
}

/** Só a própria vitrine envia: outro site não infla os números pelo navegador dos visitantes. */
function sameOrigin(request: Request, host: string): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = URL.parse(request.headers.get('origin') ?? '');
  return !!origin && normalizeHost(origin.host) === host;
}

const tooBig = () => new ApiException('validacao', 'Evento grande demais');

/** O `sendBeacon` manda texto: o tipo do conteúdo não importa, o corpo é JSON. */
async function readEvent(request: Request): Promise<UsageEvent> {
  if (Number(request.headers.get('content-length')) > MAX_BODY) throw tooBig();
  const text = await request.text();
  if (text.length > MAX_BODY) throw tooBig();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    data = undefined;
  }
  return parseInput(UsageEvent, data);
}

export async function handleUsageEvent(request: Request, deps: UsageDeps): Promise<Response> {
  const { org, host } = deps.context;
  // O domínio raiz é o site de vendas: não há vitrine nele.
  if (!org) throw new ApiException('nao_encontrado');
  if (!sameOrigin(request, host)) throw new ApiException('sem_permissao');
  const event = await readEvent(request);
  // A organização é a do `Host`; o `host` do corpo só pode confirmar.
  if (normalizeHost(event.host) !== host) {
    throw new ApiException('validacao', undefined, [
      { campo: 'host', mensagem: 'Endereço diferente do da vitrine' },
    ]);
  }
  if (!deps.allow(org.orgId)) throw new ApiException('limite_excedido');
  const listingId = event.tipo === 'vitrine_view' ? undefined : event.listingId;
  if (await deps.record(org, { ...event, listingId })) {
    deps.defer(
      deps.analytics.capture({
        event: event.tipo,
        // Novo a cada evento: não liga um ao outro nem à pessoa.
        distinctId: `anon-${crypto.randomUUID()}`,
        properties: {
          org_id: org.orgId,
          org_slug: org.slug,
          area: 'vitrine',
          listing_id: listingId,
          $host: host,
        },
      }),
    );
  }
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}
