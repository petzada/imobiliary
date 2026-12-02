import type { LocationRewrite } from '@tanstack/react-router';
import { isVitrineHost } from './host';

const swap = (url: URL, from: string, to: string) => {
  if (url.pathname === from && isVitrineHost(url.host)) url.pathname = to;
  return url;
};

/** Na vitrine (subdomínio ou domínio próprio) `/` é a rota `/vitrine`; no domínio raiz, o site. */
export const hostRewrite: LocationRewrite = {
  input: ({ url }) => swap(url, '/', '/vitrine'),
  output: ({ url }) => swap(url, '/vitrine', '/'),
};
