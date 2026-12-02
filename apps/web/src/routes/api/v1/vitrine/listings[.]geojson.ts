import { createFileRoute } from '@tanstack/react-router';
import { portfolioHandler } from '../../../../server/vitrine/respond';

export const Route = createFileRoute('/api/v1/vitrine/listings.geojson')({
  server: { handlers: { GET: portfolioHandler } },
});
