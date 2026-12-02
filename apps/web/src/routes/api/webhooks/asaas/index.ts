import { createFileRoute } from '@tanstack/react-router';
import { webhookStub } from '../../../../server/stubs/http';

// E15: troque o stub pelo handler real.
export const Route = createFileRoute('/api/webhooks/asaas/')({
  server: { handlers: { POST: webhookStub('asaas') } },
});
