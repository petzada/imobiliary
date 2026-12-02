// Middleware global (E01-06): toda requisição que chega a uma rota ou server function sabe de qual
// organização é. Este arquivo entra no cliente sem o `.server()`: use o resto só dentro dele.
import { apiError, ERRORS } from '@imobiliary/shared/contracts';
import { createMiddleware } from '@tanstack/react-start';
import { env } from 'cloudflare:workers';
import { renderToStaticMarkup } from 'react-dom/server';
import { NotFound } from '../../not-found';
import { stubsEnabled } from '../stubs/gate';
import { withDemoOrgs } from '../stubs/tenant';
import { databaseDirectory } from './directory';
import { resolveTenant, type TenantContext } from './resolve';

type Refusal = 'nao_encontrado' | 'servico_indisponivel';

function refuse(code: Refusal, pathname: string): Response {
  const { status, message } = ERRORS[code];
  const headers = new Headers({ 'cache-control': 'no-store' });
  if (/^\/(api|_serverFn)\//.test(pathname)) {
    return Response.json(apiError(code), { status, headers });
  }
  headers.set('content-type', 'text/html; charset=utf-8');
  const page = renderToStaticMarkup(
    <html lang="pt-BR">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex" />
        <title>{code === 'nao_encontrado' ? 'Página não encontrada' : message}</title>
      </head>
      <body>{code === 'nao_encontrado' ? <NotFound /> : <main>{message}</main>}</body>
    </html>,
  );
  return new Response(`<!doctype html>${page}`, { status, headers });
}

export const tenantMiddleware = createMiddleware().server(async ({ next, request, pathname }) => {
  const pass = (context: TenantContext) => next({ context });
  // O monitoramento (E01-07) chega por qualquer host e não depende do banco.
  if (pathname === '/api/health') return pass({ org: null, host: '', cacheKey: '' });

  const database = databaseDirectory(env.HYPERDRIVE.connectionString);
  const result = await resolveTenant(request, stubsEnabled() ? withDemoOrgs(database) : database);
  if (result.status === 'ok') return pass(result.context);
  if (result.status === 'desconhecido') return refuse('nao_encontrado', pathname);
  // Só o tipo do erro: a mensagem do `pg` pode trazer a string de conexão.
  const error = result.error instanceof Error ? result.error.name : typeof result.error;
  console.error({ outcome: 'tenant-lookup-failed', error });
  return refuse('servico_indisponivel', pathname);
});
