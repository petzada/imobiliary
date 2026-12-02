import { createFileRoute } from '@tanstack/react-router';
import { httpStub } from '../../../../server/stubs/http';

// E11: troque o stub pelo handler real.
export const Route = createFileRoute('/api/v1/unlock/$listingId')({
  server: { handlers: { POST: httpStub('unlock') } },
});
