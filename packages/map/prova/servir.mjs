// Build de produção da página da prova e servidor estático com compressão, para a medição valer.
// Uso: node packages/map/prova/servir.mjs [--porta 8796] [--sem-build]
import { createServer } from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { brotliCompress, gzip } from 'node:zlib';
import { build } from 'vite';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(AQUI, 'dist');
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.geojson': 'application/geo+json',
};

export async function construir() {
  await build({
    root: AQUI,
    base: './',
    publicDir: 'test-results/publico',
    logLevel: 'warn',
    build: { outDir: 'dist', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 2000 },
  });
}

/** Sobe o servidor e devolve `{ url, tamanhos, fechar }`. */
export async function servir(porta = 8796) {
  const arquivos = new Map();
  const tamanhos = {};
  for (const nome of await readdir(DIST, { recursive: true })) {
    const caminho = path.join(DIST, nome);
    if (!(await stat(caminho)).isFile()) continue;
    const cru = await readFile(caminho);
    const rota = `/${nome.split(path.sep).join('/')}`;
    const br = await promisify(brotliCompress)(cru);
    const gz = await promisify(gzip)(cru);
    arquivos.set(rota, { cru, br, gzip: gz, tipo: TIPOS[path.extname(nome)] });
    tamanhos[rota] = { bytes: cru.length, gzip: gz.length, br: br.length };
  }
  const servidor = createServer((pedido, resposta) => {
    const { pathname } = new URL(pedido.url, 'http://local');
    const arquivo = arquivos.get(pathname === '/' ? '/index.html' : pathname);
    if (!arquivo) return resposta.writeHead(404).end();
    const aceita = pedido.headers['accept-encoding'] ?? '';
    const codificacao = ['br', 'gzip'].find((c) => aceita.includes(c));
    resposta.writeHead(200, {
      'content-type': arquivo.tipo ?? 'application/octet-stream',
      'cache-control': pathname.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache',
      ...(codificacao ? { 'content-encoding': codificacao } : {}),
    });
    resposta.end(codificacao ? arquivo[codificacao] : arquivo.cru);
  });
  await new Promise((ok) => servidor.listen(porta, '127.0.0.1', ok));
  return {
    url: `http://127.0.0.1:${porta}/`,
    tamanhos,
    fechar: () => new Promise((ok) => servidor.close(ok)),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: { porta: { type: 'string', default: '8796' }, 'sem-build': { type: 'boolean' } },
  });
  if (!values['sem-build']) await construir();
  const { url, tamanhos } = await servir(Number(values.porta));
  console.table(tamanhos);
  console.log(url);
}
