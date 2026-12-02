// `pnpm --filter @imobiliary/tests ia:avaliar`: IA gravada, grava `ia/relatorio.md`.
// `... ia:avaliar:real [--modelo claude-sonnet-5-5] [--teto-usd 1]`: chama a API (é cobrado),
// com `ANTHROPIC_API_KEY` no ambiente, e grava `ia/relatorio-real-<modelo>.md`.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { AI_MODELS, DEFAULT_AI_MODEL } from '@imobiliary/shared/ai';
import { avaliar, type OpcoesDeAvaliacao, piorCasoUsd } from './avaliacao';
import { carregarConjunto } from './conjunto';

function parar(mensagem: string): never {
  console.error(`ia:avaliar: ${mensagem}`);
  process.exit(1);
}

const { values } = parseArgs({
  options: {
    real: { type: 'boolean', default: false },
    modelo: { type: 'string', default: DEFAULT_AI_MODEL },
    'teto-usd': { type: 'string', default: '1' },
  },
});

const conjunto = carregarConjunto();
const opcoes: OpcoesDeAvaliacao = {};
let arquivo = 'relatorio.md';
if (values.real) {
  const modelo = AI_MODELS.find((m) => m === values.modelo) ?? parar('modelo sem preço na tabela');
  const tetoUsd = Number(values['teto-usd']);
  if (!(tetoUsd > 0)) parar('--teto-usd deve ser um número maior que zero');
  const chave =
    process.env.ANTHROPIC_API_KEY ?? parar('ANTHROPIC_API_KEY ausente: nada foi chamado');
  const pior = piorCasoUsd(conjunto, modelo).toFixed(2);
  console.log(`Modelo ${modelo}: pior caso US$ ${pior}, teto US$ ${tetoUsd.toFixed(2)}.`);
  opcoes.real = { chave, modelo, tetoUsd, quando: new Date() };
  arquivo = `relatorio-real-${modelo}.md`;
}

const { relatorio, aprovado } = await avaliar(conjunto, opcoes);
const destino = join(import.meta.dirname, arquivo);
writeFileSync(destino, relatorio);
console.log(`${aprovado ? 'APROVADO' : 'REPROVADO'}: ${destino}`);
process.exitCode = aprovado ? 0 : 1;
