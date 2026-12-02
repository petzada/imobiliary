import { createFileRoute } from '@tanstack/react-router';
import { whatsmiauWebhookHandler } from '../../../../server/notifications/whatsmiau-http';

export const Route = createFileRoute('/api/webhooks/whatsmiau/')({
  server: { handlers: { POST: whatsmiauWebhookHandler } },
});
