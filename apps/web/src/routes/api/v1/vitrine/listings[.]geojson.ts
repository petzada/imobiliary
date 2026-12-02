import { createFileRoute } from '@tanstack/react-router';
import { httpStub } from '../../../../server/stubs/http';

// E07: troque o stub pelo handler real.
export const Route = createFileRoute('/api/v1/vitrine/listings.geojson')({
  server: { handlers: { GET: httpStub('vitrineListings') } },
});
