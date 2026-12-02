// Telas conferidas pelas regras legais: todo `rotas/*.json` entra. Épico novo só cria o arquivo
// (formato no README, "Checagens legais").
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errosDoRegistro, type Esperado } from '@imobiliary/shared/legal';

export type RotaLegal = Esperado & {
  caminho: string;
  /** Slug da organização: a tela é aberta em `{org}.localhost`. */
  org?: string;
};

export const PASTA_ROTAS_LEGAIS = fileURLToPath(new URL('./rotas', import.meta.url));

export function lerRotasLegais(pasta = PASTA_ROTAS_LEGAIS): RotaLegal[] {
  if (!existsSync(pasta)) return [];
  return readdirSync(pasta)
    .filter((arquivo) => arquivo.endsWith('.json'))
    .sort()
    .flatMap((arquivo) => {
      const rotas = JSON.parse(readFileSync(join(pasta, arquivo), 'utf8')) as RotaLegal[];
      for (const rota of rotas) {
        const erros = errosDoRegistro(rota);
        if (!rota.caminho?.startsWith('/')) erros.push('`caminho` deve começar com /');
        if (erros.length) throw new Error(`Rota legal inválida em ${arquivo}: ${erros.join('; ')}`);
      }
      return rotas;
    });
}
