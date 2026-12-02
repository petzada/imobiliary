import { createFileRoute } from '@tanstack/react-router';

import { atenderAuth } from '../../../server/auth/requisicao';

const atender = ({ request }: { request: Request }) => atenderAuth(request);

export const Route = createFileRoute('/api/auth/$')({
  server: { handlers: { GET: atender, POST: atender } },
});
