import { createFileRoute } from '@tanstack/react-router';
import { httpStub } from '../../../../server/stubs/http';

// E18: troque o stub pelo handler real.
export const Route = createFileRoute('/api/v1/privacy/requests')({
  server: { handlers: { POST: httpStub('privacyRequest') } },
});
