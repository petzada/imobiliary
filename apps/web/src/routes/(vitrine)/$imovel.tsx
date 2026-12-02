import { createFileRoute } from '@tanstack/react-router';

// Imóvel aberto na vitrine, em `/{slug}-{codigo}` (RF-12, RF-14). O layout `(vitrine)` lê o
// código da URL para marcar o card e levar a câmera; a ficha (E07-03) entra neste componente.
export const Route = createFileRoute('/(vitrine)/$imovel')({
  loader: async ({ params, parentMatchPromise }) => {
    const { conferirImovel } = await import('../../features/vitrine/carregar');
    return conferirImovel(params.imovel, (await parentMatchPromise).loaderData?.imoveis);
  },
  component: () => null,
});
