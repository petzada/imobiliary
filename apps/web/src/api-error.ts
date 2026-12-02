// `ApiException` atravessa a server function com o `body` (code, message, campos); sem isto o
// TanStack só leva a mensagem. Só tipos do contrato aqui: vai para o bundle do cliente.
import type { ApiError } from '@imobiliary/shared/contracts';
import { createSerializationAdapter } from '@tanstack/react-router';

export type ApiFailure = Error & { body: ApiError };

export const isApiFailure = (error: unknown): error is ApiFailure =>
  error instanceof Error && error.name === 'ApiException' && 'body' in error;

export const apiErrorAdapter = createSerializationAdapter({
  key: 'api-error',
  test: isApiFailure,
  toSerializable: (error) => error.body,
  fromSerializable: (body: ApiError): ApiFailure =>
    Object.assign(new Error(body.message), { name: 'ApiException', body }),
});
