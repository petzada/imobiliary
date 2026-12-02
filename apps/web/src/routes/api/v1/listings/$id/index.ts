import { createFileRoute } from '@tanstack/react-router';
import { listingHandler } from '../../../../../server/vitrine/respond';

export const Route = createFileRoute('/api/v1/listings/$id/')({
  server: { handlers: { GET: listingHandler } },
});
