import { QueryClient } from '@tanstack/react-query';
import { createRouter } from '@tanstack/react-router';
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query';
import { NotFound } from './not-found';
import { observeRouter, sendError } from './observability/client';
import { routeTree } from './routeTree.gen';
import { hostRewrite } from './tenant/rewrite';

// Um roteador e um cache por requisição no servidor: nada é compartilhado entre organizações.
export function getRouter() {
  const queryClient = new QueryClient();
  const router = createRouter({
    routeTree,
    context: { queryClient },
    rewrite: hostRewrite,
    defaultNotFoundComponent: NotFound,
    defaultOnCatch: sendError,
    defaultPreload: 'intent',
    scrollRestoration: true,
  });
  setupRouterSsrQueryIntegration({ router, queryClient });
  observeRouter(router);
  return router;
}
