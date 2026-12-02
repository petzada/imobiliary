import { createFileRoute } from '@tanstack/react-router';
import { receiveTelemetry } from '../../server/observability/handlers';

export const Route = createFileRoute('/api/telemetria')({
  server: { handlers: { POST: receiveTelemetry } },
});
