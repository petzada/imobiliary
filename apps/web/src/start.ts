import { createCsrfMiddleware, createStart } from '@tanstack/react-start';
import { apiErrorAdapter } from './api-error';
import { errorMiddleware, serverFnErrorMiddleware } from './server/observability/middleware';
import { tenantMiddleware } from './server/tenant/middleware';
import { vitrineCacheMiddleware } from './server/vitrine/cache-middleware';

// Definir o start.ts desliga o CSRF automático das server functions: declarar aqui.
const csrf = createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === 'serverFn' });

// Middleware global, na ordem de execução (SSR, rotas de API e server functions).
// `vitrineCacheMiddleware` responde acertos de cache da vitrine sem tocar no banco (E07-09);
// `tenantMiddleware` põe `org`, `host` e `cacheKey` no contexto do resto; os de erro vêm depois,
// para capturar com `org_id`.
export const startInstance = createStart(() => ({
  requestMiddleware: [csrf, vitrineCacheMiddleware, tenantMiddleware, errorMiddleware],
  functionMiddleware: [serverFnErrorMiddleware],
  serializationAdapters: [apiErrorAdapter],
}));
