// Tela real de vitrine ou ficha não fica de fora: ou está em `legal/rotas`, ou ainda é provisória.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { lerRotas } from '../full/rotas.mjs';
import { lerRotasLegais } from './rotas';

/** Rotas medidas que ainda mostram o `OkPage` do esqueleto: sem alvo para as regras. */
const PROVISORIAS: Record<string, string> = {
  '/vitrine': '../../apps/web/src/routes/(vitrine)/vitrine.tsx',
};

describe('registro das telas', () => {
  it('toda vitrine ou ficha de tests/rotas tem registro legal ou é provisória', () => {
    const registrados = new Set<string>(lerRotasLegais().map((rota) => rota.tipo));
    const medidas = lerRotas() as { caminho: string; tipo: string }[];
    for (const { caminho, tipo } of medidas) {
      if ((tipo !== 'vitrine' && tipo !== 'ficha') || registrados.has(tipo)) continue;
      const falta = `${caminho}: registre uma tela "${tipo}" em tests/legal/rotas`;
      const arquivo = PROVISORIAS[caminho];
      expect(arquivo, falta).toBeDefined();
      const fonte = readFileSync(fileURLToPath(new URL(arquivo!, import.meta.url)), 'utf8');
      expect(fonte, falta).toContain('<OkPage ');
    }
  });

  it('pasta vazia não tem alvo e registro incompleto é recusado', () => {
    const pasta = mkdtempSync(join(tmpdir(), 'legal-'));
    try {
      expect(lerRotasLegais(pasta)).toEqual([]);
      writeFileSync(join(pasta, 'e07.json'), '[{ "caminho": "/", "tipo": "vitrine" }]');
      expect(() => lerRotasLegais(pasta)).toThrow('e07.json: vitrine sem `cabecalho`');
    } finally {
      rmSync(pasta, { recursive: true, force: true });
    }
  });
});
