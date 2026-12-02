// Coletor injetado na página medida. Script clássico e sem dependências: também pode ser
// colado no console do Safari Web Inspector (iPhone) para medir fps com a mesma definição.
//   __labColetor.iniciar()  ...navegar...  __labColetor.resumir(__labColetor.parar().intervalos)
(() => {
  if (globalThis.__labColetor) return;
  const marcas = {};
  const vitais = { lcpMs: null, cls: 0, fcpMs: null };
  let intervalos = [];
  let tarefasLongas = [];
  let ativo = false;
  let quadro = 0;

  // Registra o instante (ms desde a navegação) em que a página atribui a marca.
  for (const nome of ['__mapReady', '__immersionReady']) {
    let valor = globalThis[nome];
    const anotar = () => (marcas[nome] ??= performance.now());
    const receber = (v) => {
      valor = v;
      if (v && typeof v.then === 'function') v.then(anotar, () => {});
      else if (v) anotar();
    };
    receber(valor);
    Object.defineProperty(globalThis, nome, { configurable: true, get: () => valor, set: receber });
  }

  const observar = (type, tratar) => {
    try {
      new PerformanceObserver((l) => l.getEntries().forEach(tratar)).observe({
        type,
        buffered: true,
      });
    } catch {
      // Tipo não suportado neste navegador (ex.: Safari): a métrica fica nula.
    }
  };
  observar('largest-contentful-paint', (e) => (vitais.lcpMs = e.startTime));
  observar('layout-shift', (e) => {
    if (!e.hadRecentInput) vitais.cls += e.value;
  });
  observar('paint', (e) => {
    if (e.name === 'first-contentful-paint') vitais.fcpMs = e.startTime;
  });
  observar('longtask', (e) => {
    if (ativo) tarefasLongas.push(e.duration);
  });

  const percentil = (lista, p) => {
    const ordenada = [...lista].sort((a, b) => a - b);
    return ordenada[Math.max(0, Math.ceil((p / 100) * ordenada.length) - 1)];
  };

  globalThis.__labColetor = {
    marcas,
    vitais,
    percentil,
    iniciar() {
      intervalos = [];
      tarefasLongas = [];
      ativo = true;
      let anterior = null;
      const medir = (t) => {
        if (anterior !== null) intervalos.push(t - anterior);
        anterior = t;
        if (ativo) quadro = requestAnimationFrame(medir);
      };
      quadro = requestAnimationFrame(medir);
    },
    parar() {
      ativo = false;
      cancelAnimationFrame(quadro);
      return { intervalos, tarefasLongas };
    },
    // fps médio = quadros / tempo; fps p5 = fps do quadro no percentil 95 de duração.
    resumir(lista, longas = []) {
      if (!lista.length) return null;
      const total = lista.reduce((a, b) => a + b, 0);
      const um = (n) => Math.round(n * 10) / 10;
      return {
        quadros: lista.length,
        duracaoS: um(total / 1000),
        fpsMedio: um((lista.length * 1000) / total),
        fpsP5: um(1000 / percentil(lista, 95)),
        piorQuadroMs: um(Math.max(...lista)),
        tarefasLongas: longas.length,
        maiorTarefaMs: longas.length ? um(Math.max(...longas)) : 0,
      };
    },
  };
})();
