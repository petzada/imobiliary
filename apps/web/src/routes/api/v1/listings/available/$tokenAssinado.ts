import { createFileRoute } from '@tanstack/react-router';
import { httpStub } from '../../../../../server/stubs/http';

// E10: troque o stub pelo handler real.
export const Route = createFileRoute('/api/v1/listings/available/$tokenAssinado')({
  server: { handlers: { GET: httpStub('listingAvailable') } },
});
