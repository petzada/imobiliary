import { createFileRoute } from '@tanstack/react-router';
import { forcedError } from '../../server/observability/handlers';

export const Route = createFileRoute('/api/erro-forcado')({
  server: { handlers: { GET: () => forcedError() } },
});
