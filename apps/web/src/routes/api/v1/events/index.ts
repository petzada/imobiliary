import { createFileRoute } from '@tanstack/react-router';
import { httpStub } from '../../../../server/stubs/http';

// E07: troque o stub pelo handler real.
export const Route = createFileRoute('/api/v1/events/')({
  server: { handlers: { POST: httpStub('event') } },
});
