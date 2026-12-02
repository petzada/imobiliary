import { createCsrfMiddleware, createStart } from '@tanstack/react-start';
import { apiErrorAdapter } from './api-error';
import { errorMiddleware, serverFnErrorMiddleware } from './server/observability/middleware';
import { tenantMiddleware } from './server/tenant/middleware';

// Definir o start.ts desliga o CSRF automático das server functions: declarar aqui.
const csrf = createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === 'serverFn' });

// Middleware global, na ordem de execução (SSR, rotas de API e server functions).
// `tenantMiddleware` põe `org`, `host` e `cacheKey` no contexto de todas elas; os de erro vêm
// depois, para capturar com `org_id`.
export const startInstance = createStart(() => ({
  requestMiddleware: [csrf, tenantMiddleware, errorMiddleware],
  functionMiddleware: [serverFnErrorMiddleware],
  serializationAdapters: [apiErrorAdapter],
}));
