import { createFileRoute } from '@tanstack/react-router';
import { webhookStub } from '../../../../server/stubs/http';

// E04: troque o stub pelo handler real.
export const Route = createFileRoute('/api/webhooks/pipeline/')({
  server: { handlers: { POST: webhookStub('pipeline') } },
});
