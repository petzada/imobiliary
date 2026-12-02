import { createFileRoute } from '@tanstack/react-router';
import { sitemap } from '../server/seo/handlers';

export const Route = createFileRoute('/sitemap.xml')({
  server: { handlers: { GET: sitemap } },
});
