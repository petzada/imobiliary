import { createFileRoute } from '@tanstack/react-router';
import { httpStub } from '../../../../../server/stubs/http';

// E13: troque o stub pelo handler real.
export const Route = createFileRoute('/api/v1/feeds/vrsync/{$token}.xml')({
  server: { handlers: { GET: httpStub('vrsyncFeed') } },
});
