// Corpo de demonstração das server functions. Use só dentro de um `handler`: o marcador abaixo
// quebra o build se isto (e os dados de demonstração) chegar ao cliente.
import '@tanstack/react-start/server-only';
import {
  type ApiError,
  ApiException,
  type FnInput,
  type FnOutput,
  type HttpName,
  type HttpResponse,
  type ServerFnName,
} from '@imobiliary/shared/contracts';
import {
  callHttpStub,
  callServerFnStub,
  demoBrokerProfile,
  demoOrg,
  type StubParts,
} from '@imobiliary/shared/stubs';
import { requireStubs } from './gate';

/** Valida entrada e saída contra o contrato; erro sai como `ApiException`. Não checa sessão. */
export function fnStub<K extends ServerFnName>(name: K, input: FnInput<K>): FnOutput<K> {
  requireStubs();
  return callServerFnStub(name, input);
}

/** Mesma resposta da rota pública, para o SSR da vitrine não chamar o próprio servidor. */
export function publicStub<N extends HttpName>(name: N, parts: StubParts): HttpResponse<N> {
  requireStubs();
  const { status, body } = callHttpStub(name, parts);
  if (status < 400) return body as HttpResponse<N>;
  const { code, message, campos } = body as ApiError;
  throw new ApiException(code, message, campos);
}

export function vitrineHeaderStub() {
  requireStubs();
  return { org: demoOrg, corretor: demoBrokerProfile };
}
