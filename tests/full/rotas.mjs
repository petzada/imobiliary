// Rotas medidas pelo Lighthouse e pelo teste do mapa: todo `rotas/*.json` entra.
// Cada item: { "caminho": "/x", "tipo": "site" | "vitrine" | "ficha" | "painel", "mapa"?: true }.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const TIPOS = ['site', 'vitrine', 'ficha', 'painel'];
export const PASTA_ROTAS = fileURLToPath(new URL('../rotas', import.meta.url));

export function lerRotas(pasta = PASTA_ROTAS) {
  const rotas = new Map();
  for (const arquivo of readdirSync(pasta)
    .filter((f) => f.endsWith('.json'))
    .sort()) {
    for (const rota of JSON.parse(readFileSync(join(pasta, arquivo), 'utf8'))) {
      if (!rota.caminho?.startsWith('/') || !TIPOS.includes(rota.tipo))
        throw new Error(`Rota inválida em ${arquivo}: ${JSON.stringify(rota)}`);
      if (rotas.has(rota.caminho)) throw new Error(`Rota repetida em ${arquivo}: ${rota.caminho}`);
      rotas.set(rota.caminho, rota);
    }
  }
  if (!rotas.size) throw new Error(`Nenhuma rota em ${pasta}`);
  return [...rotas.values()];
}
