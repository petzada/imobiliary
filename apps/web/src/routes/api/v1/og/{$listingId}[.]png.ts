import { createFileRoute } from '@tanstack/react-router';
import { httpStub } from '../../../../server/stubs/http';

// E08: troque o stub pelo handler real.
export const Route = createFileRoute('/api/v1/og/{$listingId}.png')({
  server: { handlers: { GET: httpStub('ogImage') } },
});
