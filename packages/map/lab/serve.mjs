// Build de produção da página de laboratório e servidor com compressão, para a medição valer.
// Uso: node packages/map/lab/serve.mjs [--port 8797]
import { execFileSync } from 'node:child_process';
import { readdir, readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { brotliCompress, gzip } from 'node:zlib';
import { build, runnerImport } from 'vite';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'dist');
const STUBS = path.join(HERE, '../../shared/src/stubs/index.ts');
const SPRITE = path.join(HERE, '../../ui/scripts/gera-sprite.mjs');
const PUBLIC = path.join(HERE, 'test-results/public');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
};

/** Os imóveis entram prontos no pacote: carregar os stubs no navegador traria o zod junto. */
async function listingsPlugin() {
  const { module } = await runnerImport(STUBS);
  return {
    name: 'lab-listings',
    resolveId: (id) => (id === 'virtual:listings' ? '\0listings' : null),
    load: (id) =>
      id === '\0listings' ? `export default ${JSON.stringify(module.demoListings)}` : null,
  };
}

export async function construct() {
  // Sem isto o `runnerImport` deixa `NODE_ENV=development` e o React sai sem minificar.
  process.env.NODE_ENV = 'production';
  // O app serve o sprite de pins em `/sprites` (ver `@imobiliary/ui/pins`).
  execFileSync(process.execPath, [SPRITE, '--saida', path.join(PUBLIC, 'sprites')]);
  await build({
    configFile: false,
    root: HERE,
    base: './',
    publicDir: PUBLIC,
    logLevel: 'warn',
    plugins: [await listingsPlugin()],
    build: { outDir: OUT, emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 2000 },
  });
}

/** Sobe o servidor e devolve `{ url, sizes, close }`. */
export async function serve(port = 8797) {
  const files = new Map();
  const sizes = {};
  for (const name of await readdir(OUT, { recursive: true })) {
    const file = path.join(OUT, name);
    if (!(await stat(file)).isFile()) continue;
    const raw = await readFile(file);
    const route = `/${name.split(path.sep).join('/')}`;
    const br = await promisify(brotliCompress)(raw);
    const gz = await promisify(gzip)(raw);
    files.set(route, { raw, br, gzip: gz, type: TYPES[path.extname(name)] });
    sizes[route] = { bytes: raw.length, gzip: gz.length, br: br.length };
  }
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://local');
    const file = files.get(pathname === '/' ? '/index.html' : pathname);
    if (!file) return response.writeHead(404).end();
    const accepted = request.headers['accept-encoding'] ?? '';
    const encoding = ['br', 'gzip'].find((name) => accepted.includes(name));
    response.writeHead(200, {
      'content-type': file.type ?? 'application/octet-stream',
      'cache-control': pathname.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache',
      ...(encoding ? { 'content-encoding': encoding } : {}),
    });
    response.end(encoding ? file[encoding] : file.raw);
  });
  await new Promise((ok) => server.listen(port, '127.0.0.1', ok));
  return {
    url: `http://127.0.0.1:${port}/`,
    sizes,
    close: () => new Promise((ok) => server.close(ok)),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { port: { type: 'string', default: '8797' } } });
  await construct();
  const { url, sizes } = await serve(Number(values.port));
  console.table(sizes);
  console.log(url);
}
