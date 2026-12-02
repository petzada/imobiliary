import type { QueryClient } from '@tanstack/react-query';
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { orgQuery } from '../tenant/org';

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // `context.org` de qualquer rota: a organização do host, ou `null` no site de vendas.
  beforeLoad: async ({ context }) => ({
    org: await context.queryClient.ensureQueryData(orgQuery),
  }),
  head: ({ match }) => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Imobiliary' },
      ...(match.context.org ? [{ name: 'imobiliary:org', content: match.context.org.slug }] : []),
    ],
  }),
  shellComponent: Document,
  component: Outlet,
});

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
