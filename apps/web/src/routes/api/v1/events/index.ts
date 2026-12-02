import { createFileRoute } from '@tanstack/react-router';
import { usageEventHandler } from '../../../../server/vitrine/events-handler';

export const Route = createFileRoute('/api/v1/events/')({
  server: { handlers: { POST: usageEventHandler } },
});
