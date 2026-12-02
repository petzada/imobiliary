// Cache de edge antes do `tenantMiddleware`: acerto não consulta o banco (E07-09). Este arquivo
// entra no cliente sem o `.server()`: use o resto só dentro dele.
import { createMiddleware } from '@tanstack/react-start';
import { cachedResponse } from './respond';

export const vitrineCacheMiddleware = createMiddleware().server(
  async ({ next, request }) => (await cachedResponse(request)) ?? next(),
);
