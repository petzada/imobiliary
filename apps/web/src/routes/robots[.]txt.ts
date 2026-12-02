import { createFileRoute } from '@tanstack/react-router';
import { robots } from '../server/seo/handlers';

export const Route = createFileRoute('/robots.txt')({
  server: { handlers: { GET: robots } },
});
