import { createFileRoute } from '@tanstack/react-router';
import { vrsyncFeedHandler } from '../../../../../server/exports/feed-http';

export const Route = createFileRoute('/api/v1/feeds/vrsync/{$token}.xml')({
  server: { handlers: { GET: vrsyncFeedHandler } },
});
