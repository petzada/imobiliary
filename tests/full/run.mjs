// O que precisa do app no ar (rodar depois do build, com `--import tsx`): banco temporário
// migrado, `wrangler dev` local, checagens legais no DOM, Playwright, Lighthouse CI e perf do mapa.
// O `verify` pede só o passo `legal`; o `verify:full`, todos.
// Uso: run.mjs [legal|e2e|lighthouse|mapa [argumentos do Playwright]]
import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { connectAs, createTestDatabase } from '@imobiliary/db/testing';
import { chromium } from 'playwright';
import { runNode } from '../../scripts/process.mjs';
import { checarLegal } from '../legal/dom.ts';
import { lerRotasLegais } from '../legal/rotas.ts';
import { testarMapa } from '../mapa/perf.mjs';
import { subirApp } from './app.mjs';
import { lerRotas } from './rotas.mjs';

const TESTES = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
const bin = (pacote, arquivo) =>
  join(require.resolve(`${pacote}/package.json`), '..', ...arquivo.split('/'));

async function playwright(base, args) {
  const codigo = await runNode([bin('@playwright/test', 'cli.js'), 'test', ...args], {
    cwd: TESTES,
    env: { ...process.env, E2E_BASE_URL: base },
  });
  return codigo === 0 ? 'ok' : 'FALHOU';
}

async function lighthouse(base) {
  // Um redirecionamento ou erro faria o orçamento da rota não ser conferido.
  for (const { caminho } of lerRotas()) {
    const { status } = await fetch(new URL(caminho, base), { redirect: 'manual' });
    if (status !== 200) throw new Error(`Rota ${caminho} de tests/rotas respondeu ${status}.`);
  }
  let resultado = 'ok';
  for (const perfil of ['desktop', 'celular']) {
    console.log(`\nLighthouse, perfil ${perfil}`);
    const codigo = await runNode(
      [bin('@lhci/cli', 'src/cli.js'), 'autorun', '--config=lighthouse/lighthouserc.cjs'],
      {
        cwd: TESTES,
        env: {
          ...process.env,
          CHROME_PATH: process.env.CHROME_PATH || chromium.executablePath(),
          LH_BASE_URL: base,
          LH_PERFIL: perfil,
        },
      },
    );
    if (codigo !== 0) resultado = 'FALHOU';
  }
  return resultado;
}

/** Dados que os épicos queiram no banco do app: todo `seed/*.mjs` exporta `default(url)`. */
async function semear(url) {
  const pasta = join(TESTES, 'seed');
  if (!existsSync(pasta)) return;
  for (const arquivo of readdirSync(pasta)
    .filter((f) => f.endsWith('.mjs'))
    .sort())
    await (await import(pathToFileURL(join(pasta, arquivo)).href)).default(url);
}

const PASSOS = {
  legal: (base) => checarLegal(base),
  e2e: (base, args) => playwright(base, args),
  lighthouse,
  mapa: (base) => testarMapa(base, lerRotas()),
};

const [pedido, ...args] = process.argv.slice(2).filter((a) => a !== '--');
if (pedido && !PASSOS[pedido]) throw new Error(`Passo desconhecido: ${pedido}`);
const nomes = pedido ? [pedido] : Object.keys(PASSOS);

// Sem tela legal registrada não há app a subir: o passo só avisa que ficou sem alvo.
if (pedido === 'legal' && !lerRotasLegais().length) {
  await checarLegal('');
  process.exit(0);
}

if (!existsSync(chromium.executablePath()))
  throw new Error(
    'Chromium do Playwright ausente: rode `pnpm --filter @imobiliary/tests exec playwright install chromium`.',
  );

const resultados = {};
const banco = await createTestDatabase();
let login;
let app;
try {
  await semear(banco.url);
  // O app entra com um login do papel da aplicação, nunca como dono: assim o RLS vale aqui.
  login = await connectAs(banco.url, 'app');
  app = await subirApp({ databaseUrl: login.url });
  console.log(`App local em ${app.url}`);
  for (const nome of nomes) {
    const inicio = Date.now();
    console.log(`\n=== ${nome} ===`);
    let situacao;
    try {
      situacao = await PASSOS[nome](app.url, args);
    } catch (erro) {
      if (erro.message.startsWith('Interrompido')) throw erro;
      console.error(erro);
      situacao = 'FALHOU';
    }
    resultados[nome] = { situacao, segundos: Math.round((Date.now() - inicio) / 1000) };
  }
} finally {
  await app?.parar();
  await login?.close();
  await banco.drop();
}

console.log('\nResumo');
for (const [nome, r] of Object.entries(resultados))
  console.log(`  ${nome.padEnd(11)} ${r.situacao} (${r.segundos} s)`);
process.exitCode = Object.values(resultados).some((r) => r.situacao === 'FALHOU') ? 1 : 0;
