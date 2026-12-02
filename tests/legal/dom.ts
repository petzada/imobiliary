// As regras legais contra o DOM renderizado: nas rotas registradas (passo `legal` do `verify` e do
// `verify:full`) ou, em um spec do Playwright, com `checarTela(page, esperado)`.
import { readFileSync } from 'node:fs';
import { checarPagina, type Esperado, type Pagina } from '@imobiliary/shared/legal';
import { type Browser, chromium, type Page } from 'playwright';
import { lerRotasLegais, type RotaLegal } from './rotas';

const COLETOR = readFileSync(new URL('./coletor.js', import.meta.url), 'utf8');
/** As larguras da E07-01: o CRECI tem de aparecer em todas. */
export const LARGURAS = [1440, 1024, 768, 375];
export const SEM_ROTAS =
  'CHECAGENS LEGAIS NO DOM: SEM ALVO. Nenhuma rota em tests/legal/rotas; ' +
  'nenhuma tela real foi conferida. Isto não é aprovação.';

export const coletar = (page: Page) => page.evaluate<Pagina>(COLETOR);
export const checarTela = async (page: Page, esperado: Esperado) =>
  checarPagina(await coletar(page), esperado);

/** Abre a tela em cada largura; cada achado sai uma vez, com as larguras em que apareceu. */
async function conferir(navegador: Browser, url: URL, rota: RotaLegal, larguras: number[]) {
  const violacoes = new Map<string, number[]>();
  const semAlvo = new Set<string>();
  for (const width of larguras) {
    const contexto = await navegador.newContext({
      viewport: { width, height: 900 },
      isMobile: width < 768,
      hasTouch: width < 768,
      locale: 'pt-BR',
      timezoneId: 'America/Sao_Paulo',
      reducedMotion: 'reduce',
    });
    try {
      const page = await contexto.newPage();
      const resposta = await page.goto(url.href, { waitUntil: 'networkidle' });
      const resultado = await checarTela(page, rota);
      const achados = resultado.violacoes.map((v) => `${v.regra}: ${v.mensagem}`);
      if (resposta?.status() !== 200) achados.unshift(`HTTP ${resposta?.status()}`);
      for (const texto of achados) violacoes.set(texto, [...(violacoes.get(texto) ?? []), width]);
      resultado.semAlvo.forEach((texto) => semAlvo.add(texto));
    } finally {
      await contexto.close();
    }
  }
  return { violacoes, semAlvo };
}

export async function checarLegal(
  base: string,
  { rotas = lerRotasLegais(), larguras = LARGURAS, log = console.log } = {},
): Promise<'ok' | 'FALHOU' | 'sem alvo'> {
  if (!rotas.length) {
    log(SEM_ROTAS);
    return 'sem alvo';
  }
  const navegador = await chromium.launch();
  let reprovadas = 0;
  try {
    for (const rota of rotas) {
      const url = new URL(rota.caminho, base);
      if (rota.org) url.hostname = `${rota.org}.localhost`;
      const { violacoes, semAlvo } = await conferir(navegador, url, rota, larguras);
      if (violacoes.size) reprovadas++;
      log(`${violacoes.size ? 'FALHOU' : 'ok'}  ${rota.tipo} ${url.href}`);
      for (const [texto, onde] of violacoes) log(`  ${texto} (larguras: ${onde.join(', ')})`);
      for (const texto of semAlvo) log(`  sem alvo: ${texto}`);
    }
  } finally {
    await navegador.close();
  }
  log(`Checagens legais no DOM: ${rotas.length} tela(s), ${reprovadas} reprovada(s).`);
  return reprovadas ? 'FALHOU' : 'ok';
}
