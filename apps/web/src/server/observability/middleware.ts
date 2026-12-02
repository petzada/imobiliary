// Captura global de erros. Este arquivo entra no cliente sem o `.server()`: use o resto só
// dentro dele.
import { createMiddleware } from '@tanstack/react-start';
import { refuse } from '../refuse';
import { captureError, isExpected, orgTags } from './report';

/** Começo do caminho: o resto pode ter id ou token. */
const prefix = (pathname: string) =>
  pathname
    .split('/')
    .slice(0, pathname.startsWith('/api/') ? 4 : 2)
    .join('/');

/**
 * Rotas de API e SSR. Depois do `tenantMiddleware`, para o erro sair com `org_id`. A resposta é
 * o 500 do produto: se o erro subisse, o Workers Logs gravaria o texto sem redação.
 */
export const errorMiddleware = createMiddleware().server(
  async ({ next, context, handlerType, pathname }) => {
    try {
      return await next();
    } catch (error) {
      if (isExpected(error)) throw error;
      captureError(error, { ...orgTags(context), origem: handlerType, caminho: prefix(pathname) });
      if (handlerType === 'serverFn') throw error;
      return refuse('erro_interno', pathname);
    }
  },
);

/** Server functions: o Start devolve o erro ao cliente sem passar pelo middleware de cima. */
export const serverFnErrorMiddleware = createMiddleware({ type: 'function' }).server(
  async ({ next, context }) => {
    try {
      return await next();
    } catch (error) {
      captureError(error, { ...orgTags(context), origem: 'serverFn' });
      throw error;
    }
  },
);
