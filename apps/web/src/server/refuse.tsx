// Página ou JSON de erro do produto, para os middlewares. Arquivo à parte e só do servidor:
// exportado de um middleware, levaria o `react-dom/server` para o cliente.
import '@tanstack/react-start/server-only';
import { apiError, ERRORS } from '@imobiliary/shared/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { NotFound } from '../not-found';

type Refusal = 'nao_encontrado' | 'erro_interno' | 'servico_indisponivel';

export function refuse(code: Refusal, pathname: string): Response {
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
