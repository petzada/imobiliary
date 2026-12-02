import { createFileRoute } from '@tanstack/react-router';
import { abrirLink, confirmarPeloLink } from '../../../../../server/listings/link';

// E10-06: o GET mostra a página; só o POST do botão confirma.
export const Route = createFileRoute('/api/v1/listings/available/$tokenAssinado')({
  server: { handlers: { GET: abrirLink, POST: confirmarPeloLink } },
});
