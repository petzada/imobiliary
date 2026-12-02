import { createFileRoute } from '@tanstack/react-router';
import { asaasWebhookHandler } from '../../../../server/billing/webhook-http';

export const Route = createFileRoute('/api/webhooks/asaas/')({
  server: { handlers: { POST: asaasWebhookHandler } },
});
