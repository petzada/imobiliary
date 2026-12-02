// Servidor local do visualizador: `pnpm --filter @imobiliary/assets-3d ver` (PORTA=4173).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(import.meta.dirname, '..');
const three = resolve(dirname(fileURLToPath(import.meta.resolve('three'))), '..');
const porta = Number(process.env.PORTA ?? 4173);
const tipos: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
};

const lista = () =>
  readdirSync(join(raiz, 'marcos'), { recursive: true, encoding: 'utf8' })
    .map((caminho) => caminho.replaceAll('\\', '/'))
    .filter((caminho) => caminho.endsWith('.json'))
    .map((caminho) => caminho.slice(0, -'.json'.length))
    .sort();

/** Só serve o que está dentro de `base`. */
function arquivo(base: string, caminho: string) {
  const alvo = resolve(base, `.${caminho}`);
  if (!alvo.startsWith(base + sep) || !statSync(alvo).isFile()) throw new Error('fora da pasta');
  return { corpo: readFileSync(alvo), tipo: tipos[extname(alvo)] ?? 'application/octet-stream' };
}

createServer((pedido, resposta) => {
  try {
    const { pathname } = new URL(pedido.url ?? '/', 'http://localhost');
    const caminho = decodeURIComponent(pathname === '/' ? '/visualizador/index.html' : pathname);
    const { corpo, tipo } =
      caminho === '/marcos.json'
        ? { corpo: JSON.stringify(lista()), tipo: 'application/json' }
        : caminho.startsWith('/three/')
          ? arquivo(three, caminho.slice('/three'.length))
          : arquivo(raiz, caminho);
    resposta.writeHead(200, { 'content-type': tipo }).end(corpo);
  } catch {
    resposta.writeHead(404).end();
  }
}).listen(porta, '127.0.0.1', () => console.log(`Visualizador em http://127.0.0.1:${porta}/`));
