// Servidor estático do catálogo construído (dist/catalogo), para os scripts de verificação.
import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

export const buildDir = resolve(import.meta.dirname, '..', 'dist', 'catalogo');

/** Sobe o servidor numa porta livre. Devolve { origin, close }. */
export async function serveCatalog() {
  if (!existsSync(join(buildDir, 'meta.json'))) {
    console.error('Catálogo não construído. Rode `pnpm catalog:build` antes.');
    process.exit(1);
  }
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = resolve(buildDir, `.${path === '/' ? '/index.html' : path}`);
    if (!file.startsWith(buildDir) || !existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}
