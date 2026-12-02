// Telemetria do navegador (D28, RNF-72): fala só com o próprio site, que repassa ao Sentry e ao
// PostHog. Sem SDK (orçamento de JS da vitrine), sem cookie e sem armazenamento; fora do painel
// o pedido nem leva credenciais.
import type { AnyRouter } from '@tanstack/react-router';
import { TELEMETRY_PATH, type Telemetry, type TelemetryEvent } from './protocol';

const MAX_ERRORS = 5;
const errors = new Set<string>();
let visit: string | undefined;
let route = '__root__';

function send(event: TelemetryEvent): void {
  // `randomUUID` só existe em contexto seguro (https ou localhost).
  visit ??= crypto.randomUUID?.() ?? `${Math.random().toString(36).slice(2)}00000000`;
  const body: Telemetry = { ...event, rota: route, visita: visit };
  void fetch(TELEMETRY_PATH, {
    method: 'POST',
    keepalive: true,
    credentials: route.startsWith('/(painel)') ? 'same-origin' : 'omit',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => undefined);
}

/** Erro do navegador. Poucos por visita, sem repetir; erro de negócio da API não conta. */
export function sendError(error: unknown): void {
  if (typeof window === 'undefined') return;
  const failure = error instanceof Error ? error : new Error(String(error));
  const { name, message, stack } = failure;
  const key = `${name}:${message}`;
  if (name === 'AbortError' || name === 'ApiException') return;
  if (errors.has(key) || errors.size >= MAX_ERRORS) return;
  errors.add(key);
  send({
    tipo: 'erro',
    nome: name.slice(0, 100),
    mensagem: message.slice(0, 1000),
    pilha: stack?.slice(0, 4000),
  });
}

/** No navegador: um evento de página por caminho visitado e os erros não tratados. */
export function observeRouter(router: AnyRouter): void {
  if (typeof window === 'undefined') return;
  let last: string | undefined;
  // `onRendered` vale também para a primeira página, hidratada do SSR; `onResolved`, não.
  router.subscribe('onRendered', () => {
    const { pathname } = router.state.location;
    // Mudar só a busca (filtros) não é outra página.
    if (pathname === last) return;
    last = pathname;
    route = router.state.matches.at(-1)?.routeId ?? '__root__';
    send({ tipo: 'pagina' });
  });
  window.addEventListener('error', (event) => {
    if (event.error) sendError(event.error);
  });
  window.addEventListener('unhandledrejection', (event) => sendError(event.reason));
}
