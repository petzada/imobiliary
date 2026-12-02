// Teste de performance do mapa no `verify:full`: usa o laboratório (E20-04) nas rotas que
// expõem `window.__mapReady`. Sem mapa, avisa que nada foi medido; não é aprovação.
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { medir } from '../lab/medir.mjs';

const SAIDA = fileURLToPath(new URL('../resultados/mapa', import.meta.url));
// Sem estes dois números não há medição de mapa.
const OBRIGATORIAS = ['interativoMs', 'fpsMedio'];

export const candidatas = (rotas) =>
  rotas.filter((r) => r.mapa || r.tipo === 'vitrine' || r.tipo === 'ficha');

async function temMarca(navegador, url, timeoutMs) {
  const pagina = await navegador.newPage();
  try {
    const resposta = await pagina.goto(url, { waitUntil: 'load' });
    if (!resposta?.ok()) throw new Error(`HTTP ${resposta?.status()} em ${url}`);
    return await pagina
      .waitForFunction(() => globalThis.__mapReady, null, { timeout: timeoutMs, polling: 100 })
      .then(() => true)
      .catch((erro) => {
        if (erro.name !== 'TimeoutError') throw erro;
        return false;
      });
  } finally {
    await pagina.close();
  }
}

export async function detectar(base, rotas, { esperaMs = 10_000 } = {}) {
  const navegador = await chromium.launch({ channel: 'chromium' });
  try {
    const marcadas = new Set();
    for (const rota of candidatas(rotas)) {
      // Rota declarada com mapa ganha o prazo cheio do laboratório.
      const prazo = rota.mapa ? Math.max(esperaMs, 30_000) : esperaMs;
      if (await temMarca(navegador, new URL(rota.caminho, base).href, prazo))
        marcadas.add(rota.caminho);
    }
    return marcadas;
  } finally {
    await navegador.close();
  }
}

/** O que medir, dado o que foi detectado. `ausentes`: declaradas com mapa e sem a marca. */
export function planejar(rotas, marcadas) {
  const ausentes = rotas.filter((r) => r.mapa && !marcadas.has(r.caminho)).map((r) => r.caminho);
  const comMapa = candidatas(rotas).filter((r) => marcadas.has(r.caminho));
  const vitrines = comMapa.filter((r) => r.tipo !== 'ficha');
  return {
    ausentes,
    alvos: (vitrines.length ? vitrines : comMapa).map((r) => r.caminho),
    ficha: rotas.find((r) => r.tipo === 'ficha')?.caminho,
  };
}

/** Veredito de um relatório do laboratório. Métrica sem dado nunca vira "ok" em silêncio. */
export function julgar(relatorio) {
  const falhas = [];
  const avisos = [];
  for (const [perfil, p] of Object.entries(relatorio.perfis)) {
    if (p.resultado === 'invalido') falhas.push(`${perfil}: WebGL por software, medição inválida`);
    for (const a of p.avaliacao) {
      const texto = `${perfil}: ${a.metrica} = ${a.valor ?? 'sem dado'} (meta ${a.meta})`;
      if (a.situacao === 'falhou') falhas.push(texto);
      else if (a.situacao === 'sem dado')
        (OBRIGATORIAS.includes(a.metrica) ? falhas : avisos).push(texto);
    }
  }
  return { falhas, avisos };
}

export async function testarMapa(
  base,
  rotas,
  { log = console.log, env = process.env, detectarEm = detectar, medirCom = medir } = {},
) {
  const { ausentes, alvos, ficha } = planejar(rotas, await detectarEm(base, rotas));
  const falhas = ausentes.map((c) => `${c}: declarada com mapa, mas sem window.__mapReady`);
  if (!alvos.length && !falhas.length) {
    log(
      'MAPA NÃO MEDIDO: nenhuma rota expõe window.__mapReady. Ainda não há o que medir; ' +
        'este passo não aprova a performance do mapa.',
    );
    return 'não medido';
  }
  for (const caminho of alvos) {
    const url = new URL(caminho, base).href;
    const { relatorio, arquivo } = await medirCom(url, {
      headless: true,
      execucoes: env.PERF_EXECUCOES || '3',
      duracao: env.PERF_DURACAO || '20',
      'duracao-foco': env.PERF_DURACAO_FOCO || '10',
      saida: SAIDA,
      ...(ficha && ficha !== caminho ? { ficha } : {}),
    });
    const veredito = julgar(relatorio);
    falhas.push(...veredito.falhas.map((f) => `${caminho} ${f}`));
    veredito.avisos.forEach((a) => log(`Aviso: ${caminho} ${a}`));
    log(`Mapa medido em ${caminho} (substituto, não é aparelho físico). JSON: ${arquivo}`);
  }
  falhas.forEach((f) => log(`FALHA: ${f}`));
  return falhas.length ? 'FALHOU' : 'ok';
}
