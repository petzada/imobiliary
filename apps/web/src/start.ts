import { createCsrfMiddleware, createStart } from '@tanstack/react-start';
import { apiErrorAdapter } from './api-error';
import { tenantMiddleware } from './server/tenant/middleware';

// Definir o start.ts desliga o CSRF automático das server functions: declarar aqui.
const csrf = createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === 'serverFn' });

// Middleware global, na ordem de execução (SSR, rotas de API e server functions).
// `tenantMiddleware` põe `org`, `host` e `cacheKey` no contexto de todas elas.
export const startInstance = createStart(() => ({
  requestMiddleware: [csrf, tenantMiddleware],
  serializationAdapters: [apiErrorAdapter],
}));
