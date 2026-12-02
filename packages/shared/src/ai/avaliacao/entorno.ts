// Distâncias, tempos e proximidade do texto contra o entorno calculado (RF-31, RF-75): cada
// distância é a calculada para o lugar citado, com "linha reta"; o tempo é o a pé; lugar fora
// do entorno não vira "perto".
import type { Nearby, NearbyCategory } from '../../contracts';
import { formatDistance } from '../../format/number';
import { distanciasSemLinhaReta } from '../../legal/distancia';
import { lerNumero } from './numeros';

export const COMPRIMENTO =
  /^\s*(km|quil[ôo]metros?|metros?(?!\s+quadrad)|mts?|m)(?![\p{L}\d²³/])/iu;
export const TEMPO = /^\s*min(?:utos?)?(?!\p{L})/iu;

const CATEGORIAS: readonly (readonly [NearbyCategory | 'outro', string])[] = [
  ['estacao', 'esta[çc](?:ão|ao|ões|oes)|trem|metrô|cptm'],
  ['escola', 'escolas?|col[ée]gios?|faculdades?|universidades?|creches?'],
  ['saude', 'hospital|hospitais|upa|ubs|saúde|cl[íi]nicas?'],
  ['mercado', 'supermercados?|hipermercados?|mercados?|atacad\\p{L}+'],
  ['parque', 'parques?|pra[çc]as?'],
  ['shopping', 'shoppings?'],
  // Lugares que o produto não calcula.
  [
    'outro',
    'centro|com[ée]rcios?|transportes?|rodovias?|ponto de [ôo]nibus|padarias?|farm[áa]cias?|' +
      'bancos?|restaurantes?|praia|aeroporto|avenidas?',
  ],
];
const REFERENCIA = new RegExp(
  `(?<!\\p{L})(?:${CATEGORIAS.map(([nome, padrao]) => `(?<${nome}>${padrao})`).join('|')})(?!\\p{L})`,
  'giu',
);

interface Lugar {
  inicio: number;
  fim: number;
  trecho: string;
  /** Itens do entorno que o trecho pode nomear; vazio: não foi calculado. */
  itens: readonly Nearby[];
}

/** Lugares citados: pelo nome do item do entorno ou pela categoria. */
function lugares(texto: string, entorno: readonly Nearby[]): Lugar[] {
  const achados: Lugar[] = [];
  let resto = texto.toLowerCase();
  for (const item of entorno.toSorted((a, b) => b.nome.length - a.nome.length)) {
    const nome = item.nome.toLowerCase();
    for (let i = resto.indexOf(nome); i >= 0; i = resto.indexOf(nome)) {
      achados.push({ inicio: i, fim: i + nome.length, trecho: item.nome, itens: [item] });
      resto = resto.slice(0, i) + ' '.repeat(nome.length) + resto.slice(i + nome.length);
    }
  }
  for (const m of resto.matchAll(REFERENCIA)) {
    const categoria = Object.entries(m.groups!).find(([, valor]) => valor !== undefined)![0];
    const itens = entorno.filter((item) => item.categoria === categoria);
    achados.push({ inicio: m.index, fim: m.index + m[0].length, trecho: m[0], itens });
  }
  return achados.sort((a, b) => a.inicio - b.inicio);
}

const FIM_DE_FRASE = /[!?;\n]|\.(?!\d)/g;
function frase(texto: string, posicao: number) {
  const cortes = [...texto.matchAll(FIM_DE_FRASE)].map((m) => m.index);
  return {
    inicio: (cortes.findLast((c) => c < posicao) ?? -1) + 1,
    fim: cortes.find((c) => c >= posicao) ?? texto.length,
  };
}

interface Medida {
  inicio: number;
  fim: number;
  tipo: 'distancia' | 'tempo';
  /** Metros ou minutos. */
  valor: number;
  trecho: string;
}

function medidas(texto: string): Medida[] {
  return [...texto.matchAll(/\d+(?:[.,]\d+)*/g)].flatMap((m) => {
    const fimDoNumero = m.index + m[0].length;
    const depois = texto.slice(fimDoNumero);
    const comprimento = COMPRIMENTO.exec(depois);
    const tempo = comprimento ? null : TEMPO.exec(depois);
    const unidade = comprimento ?? tempo;
    if (!unidade) return [];
    const fator = comprimento && /^(k|quil)/i.test(comprimento[1]!) ? 1000 : 1;
    const fim = fimDoNumero + unidade[0].length;
    return [
      {
        inicio: m.index,
        fim,
        tipo: comprimento ? ('distancia' as const) : ('tempo' as const),
        valor: Math.round(lerNumero(m[0]) * fator * 100) / 100,
        trecho: texto.slice(m.index, fim),
      },
    ];
  });
}

/** A distância do item como a tela a escreve (`423` → `420 m`; `1234` → `1,2 km`). */
function comoNaTela(metros: number) {
  const [numero, unidade] = formatDistance(metros).split(/\s/);
  return Math.round(lerNumero(numero!) * (unidade === 'km' ? 1000 : 1));
}

const LIGA_AO_LUGAR =
  /^(?:\s|,|\(|em linha reta|linha reta|de distância|de caminhada|a pé)*(?:d[aoe]s?|at[ée](?: [ao]s?)?|para(?: [ao]s?)?)\s+(?:\p{L}+\s+)?$/iu;
const A_PE = /a pé|caminhada|caminhando|andando/iu;
const OUTRO_MEIO = /^[^.;!?]{0,20}?de (carro|[ôo]nibus|bicicleta|bike|moto|metrô|trem)/iu;
const VAGO = /(?<!\p{L})(?:a )?poucos (?:passos|metros|minutos)(?!\p{L})/giu;
/** `junto` afirma mais que "perto": nem lugar calculado sustenta. */
const PERTO =
  /(?<!\p{L})(?:(?<junto>ao lado|em frente|colad[oa]|vizinh[oa])|perto|pr[óo]xim[oa]s?|acesso (?:a|ao|à|aos|às))(?!\p{L})/giu;

export interface ProblemaDeEntorno {
  trecho: string;
  motivo: string;
}

/** Por que a medida não vale; `null` quando é a calculada para o lugar citado. */
function motivoDe(
  { tipo, valor, fim }: Medida,
  lugar: Lugar | undefined,
  texto: string,
  sentenca: { inicio: number; fim: number },
  entorno: readonly Nearby[],
): string | null {
  if (tipo === 'tempo') {
    if (OUTRO_MEIO.test(texto.slice(fim))) return 'tempo que não é a pé';
    if (!A_PE.test(texto.slice(sentenca.inicio, sentenca.fim))) return 'tempo sem dizer que é a pé';
  }
  if (lugar && lugar.itens.length === 0) return `"${lugar.trecho}" não está no entorno calculado`;
  const confere = (lugar?.itens ?? entorno).some((item) =>
    tipo === 'tempo'
      ? item.minutosAPe === valor
      : item.distanciaM === valor || comoNaTela(item.distanciaM) === valor,
  );
  if (confere) return null;
  const alvo = lugar ? ` para "${lugar.trecho}"` : '';
  return `${tipo === 'tempo' ? 'tempo' : 'distância'} diferente da calculada${alvo}`;
}

/** `texto` já em algarismos. */
export function checarEntorno(texto: string, entorno: readonly Nearby[]): ProblemaDeEntorno[] {
  const problemas: ProblemaDeEntorno[] = distanciasSemLinhaReta(texto).map((trecho) => ({
    trecho,
    motivo: 'distância sem "linha reta"',
  }));
  const citados = lugares(texto, entorno);
  const lista = medidas(texto);
  let anterior: { fim: number; lugar?: Lugar } = { fim: 0 };

  lista.forEach((medida, i) => {
    const { inicio, fim } = frase(texto, medida.inicio);
    const proxima = lista[i + 1]?.inicio ?? fim;
    const naFrase = citados.filter((l) => l.inicio >= inicio && l.fim <= fim);
    const lugar =
      // "a 300 m do mercado"
      naFrase.find(
        (l) => l.inicio >= medida.fim && LIGA_AO_LUGAR.test(texto.slice(medida.fim, l.inicio)),
      ) ??
      // "mercado a 300 m"
      naFrase.findLast(
        (l) => l.fim <= medida.inicio && l.inicio >= Math.max(anterior.fim, inicio),
      ) ??
      // "mercado a 300 m (5 min a pé)"
      (anterior.fim > inicio ? anterior.lugar : undefined) ??
      naFrase.find((l) => l.inicio >= medida.fim && l.fim <= proxima);
    anterior = { fim: medida.fim, lugar };

    const motivo = motivoDe(medida, lugar, texto, { inicio, fim }, entorno);
    if (motivo) problemas.push({ trecho: medida.trecho, motivo });
  });

  for (const m of texto.matchAll(VAGO)) {
    problemas.push({ trecho: m[0], motivo: 'proximidade que não foi calculada' });
  }
  for (const m of texto.matchAll(PERTO)) {
    const { fim } = frase(texto, m.index);
    const junto = m.groups!.junto !== undefined;
    // "ao lado da sala" fala do imóvel: só conta quando o que vem depois é um lugar.
    const alcance = Math.min(fim, m.index + m[0].length + (junto ? 20 : 60));
    for (const lugar of citados) {
      if (lugar.inicio < m.index || lugar.inicio >= alcance) continue;
      if (!junto && lugar.itens.length > 0) continue;
      problemas.push({
        trecho: texto.slice(m.index, lugar.fim),
        motivo: junto
          ? 'proximidade que não foi calculada'
          : `"${lugar.trecho}" não está no entorno calculado`,
      });
    }
  }
  return problemas;
}
