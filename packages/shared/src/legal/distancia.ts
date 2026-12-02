// Distância sempre com o aviso "linha reta" ao lado (RF-31, PRD §3 itens 1 e 7, CDC arts. 37 e 38).

// Metros ou quilômetros; `m²`, `min`, `mil`, `mi` e `m/s` ficam de fora.
const COMPRIMENTO =
  /(?<![\p{L}\d.,])\d+(?:[.,]\d+)*\s*(?:kms?|quil[oô]metros?|metros?|mts?|m)(?![\p{L}\d²³/])/giu;
const ROTULO_DEPOIS = /^[\s·•|(,–—-]*(?:de\s+distância\s+)?(?:em\s+)?linha\s+reta/iu;
const ROTULO_ANTES = /linha\s+reta\s*[:(,·–—-]?\s*(?:a\s+)?(?:cerca\s+de\s+|≈\s*)?$/iu;
// Em texto do corretor, só a afirmação de proximidade conta: "10 m de frente" é medida do imóvel.
const PROXIMIDADE_ANTES =
  /(?<!\p{L})(?:a|à|há|distante)\s+(?:(?:apenas|só|cerca\s+de|menos\s+de|uns|até|aproximadamente)\s+)?$/iu;
const PROXIMIDADE_DEPOIS = /^\s*(?:de\s+distância|d[ao]s?(?!\p{L})|daqui|a\s+pé)/iu;

export const temDistancia = (texto: string): boolean => texto.search(COMPRIMENTO) >= 0;

/** Distâncias do texto sem "linha reta" ao lado. Cada rótulo vale para uma distância só. */
export function distanciasSemLinhaReta(texto: string, { textoLivre = false } = {}): string[] {
  const faltas: string[] = [];
  let usado = 0;
  const achados = [...texto.matchAll(COMPRIMENTO)];
  achados.forEach((achado, i) => {
    const fim = achado.index + achado[0].length;
    const depois = texto.slice(fim, achados[i + 1]?.index ?? texto.length);
    const antes = texto.slice(usado, achado.index);
    const rotulo = ROTULO_DEPOIS.exec(depois);
    usado = fim + (rotulo?.[0].length ?? 0);
    if (rotulo || ROTULO_ANTES.test(antes)) return;
    if (textoLivre && !PROXIMIDADE_ANTES.test(antes) && !PROXIMIDADE_DEPOIS.test(depois)) return;
    faltas.push(achado[0]);
  });
  return faltas;
}
