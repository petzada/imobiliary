// Orçamentos da PRD §9.7 traduzidos para o Lighthouse. 1 KB = 1000 bytes, como no laboratório.
import { lerRotas } from '../full/rotas.mjs';

export const NUMERO_DE_EXECUCOES = 3;
/**
 * A vitrine só baixa o código do mapa depois de ler o manifesto dos tiles (E07-01). Com o
 * manifesto recusado, a medição não depende de haver um Worker de tiles no ar nesta máquina.
 */
export const SEM_MAPA = ['*/coverage.json'];

const PERFIS = {
  desktop: { lcpMs: 2000, dadosBytes: 1.5e6 },
  celular: { lcpMs: 2500, dadosBytes: 1e6 },
};

const max = (maxNumericValue) => ['error', { maxNumericValue }];

export function orcamentos(tipo, perfil) {
  const p = PERFIS[perfil];
  const comum = {
    'cumulative-layout-shift': max(0.1),
    // O INP (≤ 200 ms) só existe com usuário; em laboratório, o substituto é o TBT. Na mesma
    // página ele varia de 0 a 200 ms conforme a carga da máquina, por isso vale a mediana.
    'total-blocking-time': ['error', { maxNumericValue: 200, aggregationMethod: 'median' }],
  };
  if (tipo === 'painel') return { ...comum, 'resource-summary:script:size': max(250e3) };
  const publico = { ...comum, 'largest-contentful-paint': max(p.lcpMs) };
  if (tipo === 'site') return publico;
  // A §9.7 conta o JS da vitrine sem o mapa: `SEM_MAPA` tira a biblioteca desta conta, sem
  // afrouxar o número. O mapa é medido à parte, no laboratório (`tests/mapa`).
  return {
    ...publico,
    'resource-summary:script:size': max(120e3),
    'resource-summary:total:size': max(p.dadosBytes),
  };
}

const escapar = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Configuração do `lhci autorun` para um perfil contra o app em `base`. */
export function configurar({ base, perfil, rotas = lerRotas() }) {
  if (!base)
    throw new Error('LH_BASE_URL ausente: rode `pnpm --filter @imobiliary/tests lighthouse`.');
  if (!PERFIS[perfil]) throw new Error(`Perfil do Lighthouse desconhecido: ${perfil}`);
  const url = (rota) => new URL(rota.caminho, base).href;
  const tipos = [...new Set(rotas.map((r) => r.tipo))];
  return {
    ci: {
      collect: {
        url: rotas.map(url),
        numberOfRuns: NUMERO_DE_EXECUCOES,
        settings: {
          ...(perfil === 'desktop' ? { preset: 'desktop' } : {}),
          onlyCategories: ['performance'],
          blockedUrlPatterns: SEM_MAPA,
          chromeFlags: '--headless=new',
        },
      },
      assert: {
        assertMatrix: tipos.map((tipo) => ({
          matchingUrlPattern: `^(${rotas
            .filter((r) => r.tipo === tipo)
            .map((r) => escapar(url(r)))
            .join('|')})$`,
          // Com 3 execuções, o p75 da §9.7 é a pior delas.
          aggregationMethod: 'pessimistic',
          assertions: orcamentos(tipo, perfil),
        })),
      },
      upload: { target: 'filesystem', outputDir: `resultados/lighthouse/${perfil}` },
    },
  };
}
