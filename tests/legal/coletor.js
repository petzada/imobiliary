// Roda dentro da página (vai como texto para o `page.evaluate`) e devolve o retrato do que está
// visível, no formato `Pagina` de `@imobiliary/shared/legal`. Não lê `::before`/`::after`, iframes
// nem shadow DOM, e não percebe um elemento coberto por outro.
(() => {
  const pagina = { escopos: [], blocos: [], controles: [] };
  const IGNORAR = ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'SELECT', 'TEXTAREA'];
  const CONTROLE =
    'a[href], button, [role=button], input[type=submit], input[type=button],' +
    ' [data-legal=contato], [data-legal=preco]';
  let atual = null;
  let anterior = null;

  const fechar = () => {
    if (atual?.trechos.some((t) => t.texto.trim())) pagina.blocos.push(atual);
    atual = anterior = null;
  };
  const anexar = (contexto, trecho) => {
    atual ??= {
      trechos: [],
      escopos: contexto.escopos,
      textoLivre: contexto.textoLivre,
      medida: contexto.medida,
    };
    atual.trechos.push(trecho);
  };

  // Escondido de quem enxerga, inclusive pelo padrão "só leitor de tela". Um `body` sem altura,
  // comum em tela cheia de mapa, não esconde o que está posicionado dentro dele.
  const escondido = (el, estilo, caixa) =>
    estilo.display === 'none' ||
    Number(estilo.opacity) < 0.1 ||
    /^inset\((50|100)%/.test(estilo.clipPath) ||
    estilo.clip.startsWith('rect(0') ||
    (el !== document.body &&
      estilo.display !== 'contents' &&
      estilo.overflow !== 'visible' &&
      (caixa.width <= 1 || caixa.height <= 1));

  const naTela = (r) =>
    r.width > 1 && r.height > 1 && r.right + scrollX > 0 && r.bottom + scrollY > 0;

  function texto(no, contexto) {
    if (!no.data.trim()) {
      if (atual) anexar(contexto, { texto: ' ', fontePx: contexto.fontePx });
      return;
    }
    const { estilo, corte } = contexto;
    if (estilo.visibility !== 'visible' || /rgba\(.*, 0\)$/.test(estilo.color)) return;
    const faixa = document.createRange();
    faixa.selectNodeContents(no);
    const caixas = [...faixa.getClientRects()].filter(naTela);
    if (!caixas.length) return;
    // Elementos vizinhos mas separados na tela não viram uma palavra só.
    const primeira = caixas[0];
    if (
      anterior &&
      (primeira.left - anterior.right > 1.5 ||
        primeira.top >= anterior.bottom ||
        primeira.bottom <= anterior.top)
    )
      anexar(contexto, { texto: ' ', fontePx: contexto.fontePx });
    const cortado =
      !!corte &&
      caixas.some((r) => {
        const meio = (r.top + r.bottom) / 2;
        return (
          r.left < corte.left - 1 ||
          r.right > corte.right + 1 ||
          meio < corte.top ||
          meio > corte.bottom
        );
      });
    anexar(contexto, { texto: no.data, fontePx: contexto.fontePx, ...(cortado && { cortado }) });
    anterior = caixas.at(-1);
  }

  function elemento(el, pai) {
    if (IGNORAR.includes(el.tagName)) return;
    const estilo = getComputedStyle(el);
    const caixa = el.getBoundingClientRect();
    if (escondido(el, estilo, caixa)) return;
    const marca = el.getAttribute('data-legal');
    const matriz = new DOMMatrixReadOnly(
      estilo.transform === 'none' ? undefined : estilo.transform,
    );
    const escala = pai.escala * Math.hypot(matriz.c, matriz.d);
    let { corte, escopos } = pai;
    if (/auto|scroll/.test(estilo.overflow) || estilo.position === 'fixed') corte = null;
    else if (/hidden|clip/.test(estilo.overflow) && el !== document.body) {
      corte = {
        left: Math.max(caixa.left, corte?.left ?? -Infinity),
        right: Math.min(caixa.right, corte?.right ?? Infinity),
        top: Math.max(caixa.top, corte?.top ?? -Infinity),
        bottom: Math.min(caixa.bottom, corte?.bottom ?? Infinity),
      };
    }
    // Uma distância marcada é um bloco só, mesmo com número e rótulo em linhas diferentes.
    const unido = pai.unido || marca === 'distancia';
    const quebra =
      !pai.unido && (marca === 'distancia' || !/^(inline|contents)/.test(estilo.display));
    if (quebra || el.tagName === 'BR') fechar();
    if (marca === 'cabecalho' || marca === 'ficha' || marca === 'anuncio') {
      fechar();
      escopos = [...escopos, pagina.escopos.length];
      pagina.escopos.push({ tipo: marca, status: el.getAttribute('data-status') });
    }
    const contexto = {
      estilo,
      escala,
      fontePx: Math.round(parseFloat(estilo.fontSize) * escala * 100) / 100,
      corte,
      escopos,
      unido,
      textoLivre: pai.textoLivre || marca === 'texto-livre',
      medida: el.matches('.maplibregl-ctrl-scale')
        ? 'escala'
        : (el.getAttribute('data-medida') ?? pai.medida),
    };
    const visivel = estilo.visibility === 'visible' && naTela(caixa);
    if (visivel && el.matches(CONTROLE)) {
      pagina.controles.push({
        rotulo: el.getAttribute('aria-label') || el.textContent || el.value || el.title || '',
        href: el.getAttribute('href'),
        marca,
        escopos,
      });
    }
    // Logotipo no lugar do nome: a altura da imagem vale como o tamanho dele.
    if (visivel && marca === 'nome' && /^(img|svg)$/i.test(el.tagName)) {
      fechar();
      anexar(contexto, {
        texto: el.getAttribute('alt') ?? el.getAttribute('aria-label') ?? '',
        fontePx: caixa.height,
      });
      fechar();
      return;
    }
    for (const filho of el.childNodes) {
      if (filho.nodeType === Node.TEXT_NODE) texto(filho, contexto);
      else if (filho.nodeType === Node.ELEMENT_NODE) elemento(filho, contexto);
    }
    if (quebra || marca === 'cabecalho' || marca === 'ficha' || marca === 'anuncio') fechar();
  }

  elemento(document.body, {
    escala: 1,
    corte: null,
    escopos: [],
    unido: false,
    textoLivre: false,
    medida: null,
  });
  fechar();
  return pagina;
})();
