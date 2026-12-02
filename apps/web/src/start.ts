import { createCsrfMiddleware, createStart } from '@tanstack/react-start';
import { apiErrorAdapter } from './api-error';

// Definir o start.ts desliga o CSRF automático das server functions: declarar aqui.
const csrf = createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === 'serverFn' });

// Middleware global, na ordem de execução (SSR, rotas de API e server functions).
// A resolução da organização pelo Host (E01-06) entra nesta lista.
export const startInstance = createStart(() => ({
  requestMiddleware: [csrf],
  serializationAdapters: [apiErrorAdapter],
}));
