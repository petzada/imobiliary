// Recebe a telemetria do navegador e repassa ao rastreador de erros e à análise de uso, com a
// organização do host. Endereço público: só aceita o próprio site, corpo pequeno e volume curto.
import type { Analytics, ErrorTracker } from '@imobiliary/observability';
import type { Telemetry } from '../../observability/protocol';
import type { TenantContext } from '../tenant/resolve';

export interface TelemetryDeps {
  context: Partial<TenantContext>;
  analytics: Analytics;
  tracker: ErrorTracker;
  /** Id do usuário logado (D28: só consultado no painel). */
  identify: (request: Request) => Promise<string | null>;
  defer: (work: Promise<unknown>) => void;
  allow: (tipo: Telemetry['tipo']) => boolean;
}

const MAX_BODY = 16 * 1024;
const ROUTE = /^(?:__root__|\/[\w$(){}./-]{0,200})$/;
const VISIT = /^[A-Za-z0-9-]{8,64}$/;

/** Teto por janela em cada isolate: contém abuso sem guardar IP. */
export function createLimiter(
  limits: Record<Telemetry['tipo'], number>,
  windowMs = 60_000,
  now: () => number = Date.now,
): TelemetryDeps['allow'] {
  let start = 0;
  let used: Partial<Record<Telemetry['tipo'], number>> = {};
  return (tipo) => {
    if (now() - start >= windowMs) [start, used] = [now(), {}];
    used[tipo] = (used[tipo] ?? 0) + 1;
    return used[tipo] <= limits[tipo];
  };
}

function sameOrigin(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = request.headers.get('origin');
  return !!origin && URL.parse(origin)?.host === new URL(request.url).host;
}

function parse(body: string): Telemetry | undefined {
  let data: Record<string, unknown>;
  try {
    data = Object(JSON.parse(body)) as Record<string, unknown>;
  } catch {
    return undefined;
  }
  const { tipo, rota, visita, nome, mensagem, pilha } = data;
  if (typeof rota !== 'string' || !ROUTE.test(rota)) return undefined;
  if (typeof visita !== 'string' || !VISIT.test(visita)) return undefined;
  if (tipo === 'pagina') return { tipo, rota, visita };
  if (tipo !== 'erro' || typeof nome !== 'string' || typeof mensagem !== 'string') return undefined;
  // O navegador já corta; aqui não se confia nisso.
  return {
    tipo,
    rota,
    visita,
    nome: nome.slice(0, 100),
    mensagem: mensagem.slice(0, 1000),
    pilha: typeof pilha === 'string' ? pilha.slice(0, 4000) : undefined,
  };
}

export async function handleTelemetry(request: Request, deps: TelemetryDeps): Promise<Response> {
  const reply = (status: number) =>
    new Response(null, { status, headers: { 'cache-control': 'no-store' } });
  if (!sameOrigin(request)) return reply(403);
  if (Number(request.headers.get('content-length')) > MAX_BODY) return reply(413);
  const body = await request.text();
  if (body.length > MAX_BODY) return reply(413);
  const message = parse(body);
  if (!message) return reply(400);
  if (!deps.allow(message.tipo)) return reply(429);

  const { rota, visita } = message;
  const { org, host = '' } = deps.context;
  const area = /^\/\((site|vitrine|painel|admin)\)/.exec(rota)?.[1];
  const orgProps = { org_id: org?.orgId, org_slug: org?.slug };

  if (message.tipo === 'erro') {
    const error = Object.assign(new Error(message.mensagem), {
      name: message.nome,
      stack: message.pilha,
    });
    const tags = { ...orgProps, host, area, rota, runtime: 'navegador' };
    deps.defer(deps.tracker.captureException(error, tags));
    return reply(204);
  }

  const user = area === 'painel' ? await deps.identify(request) : null;
  const path = rota === '__root__' ? '/404' : rota.replace(/\/\([^/]*\)/g, '').replace(/\/$/, '');
  deps.defer(
    deps.analytics.capture({
      event: '$pageview',
      distinctId: user ?? `anon-${visita}`,
      identified: user !== null,
      properties: {
        ...orgProps,
        area,
        rota,
        $host: host,
        $pathname: path || '/',
        $current_url: `https://${host}${path || '/'}`,
      },
    }),
  );
  return reply(204);
}
