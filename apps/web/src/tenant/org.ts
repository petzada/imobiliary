// A organização do host nas telas: `context.org` das rotas (definido na raiz).
import { queryOptions } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';

/** O que o navegador sabe da organização. Id, estado da conta e CRECI ficam no servidor. */
export interface PublicOrg {
  slug: string;
}

export const currentOrg = createServerFn({ method: 'GET' }).handler(
  ({ context }): PublicOrg | null => context.org && { slug: context.org.slug },
);

/** O host não muda sem recarregar a página: uma consulta por visita. */
export const orgQuery = queryOptions({
  queryKey: ['org'],
  queryFn: () => currentOrg(),
  staleTime: Infinity,
  gcTime: Infinity,
});
