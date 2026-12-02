// Rotas públicas com resposta de demonstração. O épico dono troca, na rota dele, o stub pelo
// handler real. Só no servidor: o marcador abaixo quebra o build se isto chegar ao cliente.
import '@tanstack/react-start/server-only';
import { apiError, ERRORS, type HttpName, type WebhookName } from '@imobiliary/shared/contracts';
import { callHttpStub, callWebhookStub, type StubResponse } from '@imobiliary/shared/stubs';
import { stubsEnabled } from './gate';

interface Context {
  request: Request;
  params?: unknown;
}

const unavailable = () =>
  Response.json(apiError('nao_implementado'), { status: ERRORS.nao_implementado.status });

function toResponse({ status, contentType, body }: StubResponse): Response {
  const headers = new Headers({ 'cache-control': 'no-store' });
  if (contentType) headers.set('content-type', contentType);
  const raw = typeof body === 'string' || body instanceof Uint8Array;
  const payload = body === undefined ? null : raw ? (body as BodyInit) : JSON.stringify(body);
  return new Response(payload, { status, headers });
}

const readJson = (request: Request): Promise<unknown> => request.json().catch(() => undefined);

export const httpStub =
  (name: HttpName) =>
  async ({ request, params }: Context): Promise<Response> => {
    if (!stubsEnabled()) return unavailable();
    const body = request.method === 'POST' ? await readJson(request) : undefined;
    return toResponse(callHttpStub(name, { params, query: new URL(request.url).search, body }));
  };

export const webhookStub =
  (name: WebhookName) =>
  async ({ request }: Context): Promise<Response> => {
    if (!stubsEnabled()) return unavailable();
    const headers = Object.fromEntries(request.headers);
    return toResponse(callWebhookStub(name, { headers, body: await readJson(request) }));
  };
