// Partes puras do laboratório: perfis, metas da §9.7, detecção de GPU, agregação e planilha.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const contexto = vm.createContext({
  performance,
  PerformanceObserver: class {
    observe() {}
  },
});
vm.runInContext(readFileSync(new URL('./coletor.js', import.meta.url), 'utf8'), contexto);
export const { resumir, percentil } = contexto.__labColetor;

export const PERFIS = {
  notebook: {
    aparelho: 'Substituto: notebook com gráfico integrado',
    contexto: { viewport: { width: 1536, height: 864 }, deviceScaleFactor: 1.25 },
    cpu: 1,
    rede: null,
    toque: false,
    metas: {
      interativoMs: 3000,
      fps: 50,
      dadosMb: 1.5,
      memoriaMb: 600,
      fichaLcpMs: 2000,
      imersaoMs: 1500,
    },
  },
  android: {
    aparelho: 'Substituto: Android intermediário emulado (CPU 4x, 4G)',
    contexto: {
      viewport: { width: 412, height: 823 },
      deviceScaleFactor: 2.625,
      isMobile: true,
      hasTouch: true,
      userAgent:
        'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
    },
    cpu: 4,
    rede: '4g',
    toque: true,
    memoriaGb: 4,
    metas: {
      interativoMs: 4500,
      fps: 30,
      dadosMb: 1,
      memoriaMb: 300,
      fichaLcpMs: 2500,
      imersaoMs: null,
    },
  },
};

// Latência em ms; vazão em bytes por segundo.
export const REDES = {
  '4g': { latency: 170, downloadThroughput: 9e6 / 8, uploadThroughput: 1.5e6 / 8 },
  '4g-lenta': { latency: 560, downloadThroughput: 1.6e6 / 8, uploadThroughput: 0.75e6 / 8 },
};

export const gpuPorSoftware = (renderer) =>
  !renderer || /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);

export const mb = (bytes) => (bytes == null ? null : Math.round((bytes / 1e6) * 100) / 100);

const validos = (lista) => lista.filter((v) => v != null);
const aplicar = (lista, f) => (validos(lista).length ? f(validos(lista)) : null);

/** Consolida várias execuções: p75 para tempos, mediana para fps e bytes, máximo para memória. */
export function consolidar(execucoes) {
  const de = (f) => execucoes.map(f);
  const p75 = (f) => aplicar(de(f), (l) => Math.round(percentil(l, 75)));
  const mediana = (f) => aplicar(de(f), (l) => percentil(l, 50));
  const maximo = (f) => aplicar(de(f), (l) => Math.max(...l));
  // Uma execução sem a marca torna o p75 enganoso: sem dado.
  const completo = (f) => (de(f).every((v) => v != null) ? p75(f) : null);
  return {
    interativoMs: completo((e) => e.vitrine.interativoMs),
    fpsMedio: mediana((e) => e.navegacao.fpsMedio),
    fpsP5: mediana((e) => e.navegacao.fpsP5),
    fichaLcpMs: p75((e) => e.ficha?.lcpMs),
    imersaoMs: p75((e) => e.foco?.imersaoMs),
    fpsFoco: mediana((e) => e.foco?.fps?.fpsMedio),
    dadosMb: mediana((e) => e.vitrine.dadosAteInterativoMb),
    totalMb: mediana((e) => e.transferencia.totalMb),
    heapJsMb: maximo((e) => e.memoria.heapJsMb),
    memoriaAbaMb: maximo((e) => e.memoria.abaMb),
  };
}

export function avaliar(resumo, metas) {
  const regras = [
    ['interativoMs', metas.interativoMs, '<='],
    ['fpsMedio', metas.fps, '>='],
    ['dadosMb', metas.dadosMb, '<='],
    ['memoriaAbaMb', metas.memoriaMb, '<='],
    ['fichaLcpMs', metas.fichaLcpMs, '<='],
    ['imersaoMs', metas.imersaoMs, '<='],
  ];
  return regras
    .filter(([, meta]) => meta != null)
    .map(([metrica, meta, op]) => {
      const valor = resumo[metrica];
      const passou = op === '<=' ? valor <= meta : valor >= meta;
      return {
        metrica,
        valor,
        meta: `${op} ${meta}`,
        situacao: valor == null ? 'sem dado' : passou ? 'ok' : 'falhou',
      };
    });
}

export function veredito(avaliacao, valido) {
  if (!valido) return 'invalido';
  if (avaliacao.some((a) => a.situacao === 'falhou')) return 'falhou';
  return avaliacao.some((a) => a.situacao === 'sem dado') ? 'incompleto' : 'ok';
}

export const COLUNAS = [
  'data',
  'marco',
  'aparelho',
  'tipo',
  'url',
  'execucoes',
  'interativo_p75_ms',
  'fps_medio',
  'fps_p5',
  'ficha_lcp_p75_ms',
  'imersao_p75_ms',
  'fps_foco',
  'dados_ate_interativo_mb',
  'total_mb',
  'heap_js_mb',
  'memoria_aba_mb',
  'gpu',
  'resultado',
  'observacoes',
];

const celula = (v) => {
  const t = v == null ? '' : String(v);
  return /[",\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
};

export const linhaCsv = (dados) => COLUNAS.map((c) => celula(dados[c])).join(',');

/** URL sem usuário, query e fragmento: nada de token ou dado pessoal na planilha. */
export function urlLimpa(url) {
  const u = new URL(url);
  return `${u.origin}${u.pathname}`;
}
