import { createFileRoute } from '@tanstack/react-router';

// A carteira sem imóvel aberto: tudo o que aparece é do layout `(vitrine)`. O componente vazio
// mantém a rota no manifesto do build, de onde `pnpm orcamento-js` lê o que medir.
export const Route = createFileRoute('/(vitrine)/vitrine')({ component: () => null });
