import { createFileRoute } from '@tanstack/react-router';
import { webhookStub } from '../../../../server/stubs/http';

// E11: troque o stub pelo handler real.
export const Route = createFileRoute('/api/webhooks/whatsmiau/')({
  server: { handlers: { POST: webhookStub('whatsmiau') } },
});
