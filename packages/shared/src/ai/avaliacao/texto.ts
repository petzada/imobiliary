// Checagens determinísticas do texto do anúncio (RF-75, PRD §14 e §16), sem IA e sem rede:
// servem ao conjunto de avaliação (E14-04), à geração em produção (E14-02: regenerar ou avisar)
// e às checagens legais (E18-05). Na dúvida, apontam.
import { DESCRIPTION_MAX, type Nearby, TITLE_MAX, TITLE_MIN } from '../../contracts';
import type { ImovelParaIa } from '../texto';
import { checarEntorno, COMPRIMENTO, TEMPO } from './entorno';
import { emAlgarismos, lerNumero } from './numeros';

export type RegraDoTexto = 'limite' | 'numero' | 'distancia' | 'superlativo';

export interface Achado {
  regra: RegraDoTexto;
  campo: 'titulo' | 'descricao';
  trecho: string;
  mensagem: string;
}

/** O que o texto pode afirmar: os dados do imóvel enviados à IA e o entorno calculado. */
export interface FatosDoTexto {
  imovel: ImovelParaIa;
  entorno?: readonly Nearby[];
}

const SUPERLATIVOS = [
  '(?:o|a|os|as) melhor(?:es)?',
  'melhor(?:es)? (?:localiza\\p{L}+|pre[çc]os?|op[çc][ãa]o|escolha|regi[ãa]o|bairro|vista|oportunidade|neg[óo]cio|custo)',
  '(?:o|a|os|as) maior(?:es)?(?= (?!parte)\\p{L})',
  '(?:o|a|os|as) mais \\p{L}+ d[aoe]s?',
  '[úu]nic[oa]s?',
  'imperd[íi]ve(?:l|is)',
  'imbat[íi]ve(?:l|is)',
  'incompar[áa]ve(?:l|is)',
  'inigual[áa]ve(?:l|is)',
  'insuper[áa]ve(?:l|is)',
  'sem (?:igual|compara[çc][ãa]o|concorr[êe]ncia)',
  'perfeit[oa]s?',
  'impec[áa]ve(?:l|is)',
  'exclusiv(?:[oa]s?|idade)',
  '\\p{L}+[íi]ssim[oa]s?',
  'd(?:os|e) (?:seus )?sonhos',
  'n[úu]mero (?:um|1)',
  'valoriza[çc][ãa]o (?:garantida|certa)',
  'garantia de valoriza[çc][ãa]o',
  '(?:retorno|lucro|investimento) (?:garantido|certo)',
  'abaixo do (?:valor|pre[çc]o) de mercado',
];
const SUPERLATIVO = new RegExp(`(?<!\\p{L})(?:${SUPERLATIVOS.join('|')})(?!\\p{L})`, 'giu');

const CONTAGENS = [
  ['quartos', 'quartos?|dormit[óo]rios?|dorms?'],
  ['suites', 'su[íi]tes?'],
  ['banheiros', 'banheiros?'],
  ['vagas', 'vagas?|carros?'],
  ['pavimentos', 'andares|pavimentos?'],
] as const;
const DINHEIRO = ['preco', 'condominio', 'iptuAnual'] as const;
const AREAS = ['areaUtil', 'areaTotal'] as const;
const NUMERICOS = [
  ...DINHEIRO,
  ...AREAS,
  ...CONTAGENS.map(([campo]) => campo),
  'andar',
  'ano',
] as const;
type CampoNumerico = (typeof NUMERICOS)[number];

const ROTULOS: Readonly<Record<CampoNumerico, string>> = {
  preco: 'preço',
  condominio: 'condomínio',
  iptuAnual: 'IPTU anual',
  areaUtil: 'área útil',
  areaTotal: 'área total',
  quartos: 'quartos',
  suites: 'suítes',
  banheiros: 'banheiros',
  vagas: 'vagas',
  pavimentos: 'pavimentos',
  andar: 'andar',
  ano: 'ano',
};

/** Área útil, total ou qualquer das duas, conforme o que o texto diz em volta. */
function areas(antes: string, depois: string): readonly CampoNumerico[] {
  const perto = `${antes.slice(-20)} ${depois.slice(0, 18).split(/ e |[,.;]/u)[0]}`;
  const util = /útil|úteis|privativ/iu.test(perto);
  const total = /total|totais|terreno|lote/iu.test(perto);
  return util === total ? AREAS : util ? ['areaUtil'] : ['areaTotal'];
}

/** Que campo o número afirma, pelas palavras em volta. `[]`: nada nos dados pode sustentar. */
function camposDo(antes: string, depois: string): readonly CampoNumerico[] {
  // Porcentagem e hora não existem nos dados.
  if (/^\s*(%|por cento|(?:h|horas?)(?!\p{L}))/iu.test(depois)) return [];
  if (/R\$\s*$/u.test(antes) || /^\s*(?:de )?reais/iu.test(depois)) {
    // Preço por metro quadrado é conta que os dados não trazem.
    if (/^\s*(?:reais\s*)?(?:\/|por )\s*(?:m²|m2|metro)/iu.test(depois)) return [];
    const seguinte = /^\s*(?:reais )?(?:de |do )(condom|iptu)/iu.exec(depois)?.[1];
    const citado =
      seguinte ?? [...antes.matchAll(/condom|iptu|aluguel|pre[çc]o|venda|loca[çc]/giu)].at(-1)?.[0];
    if (!citado) return DINHEIRO;
    if (/^condom/iu.test(citado)) return ['condominio'];
    return /^iptu/iu.test(citado) ? ['iptuAnual'] : ['preco'];
  }
  if (/^\s*[º°ª]/u.test(depois) || /^\s*andar(?!es)/iu.test(depois)) return ['andar'];
  const unidade = /^\s*(?:m²|m2|metros? quadrados?)/iu.exec(depois)?.[0];
  if (unidade) return areas(antes, depois.slice(unidade.length));
  for (const [campo, nomes] of CONTAGENS) {
    const depoisDoNumero = new RegExp(`^\\s*(?:\\p{L}+\\s+){0,2}?(?:${nomes})(?!\\p{L})`, 'iu');
    if (depoisDoNumero.test(depois)) return [campo];
  }
  if (/área (?:útil|privativa|total|construída)[^\d,]{0,12}$/iu.test(antes)) {
    return areas(antes, depois);
  }
  for (const [campo, nomes] of CONTAGENS) {
    if (new RegExp(`(?:${nomes})\\s*:\\s*$`, 'iu').test(antes)) return [campo];
  }
  if (/(?:andar|subsolo)\s*:?\s*$/iu.test(antes)) return ['andar'];
  if (/(?:constru\p{L}+|entregue|ano)(?: (?:em|de))?\s*:?\s*$/iu.test(antes)) return ['ano'];
  if (/condom\p{L}+\D{0,15}$/iu.test(antes)) return ['condominio'];
  if (/iptu\D{0,15}$/iu.test(antes)) return ['iptuAnual'];
  return NUMERICOS;
}

/** "Portaria 24 h" é nome de característica, não número nem tempo. */
function semPortaria(texto: string, { imovel }: FatosDoTexto) {
  const { caracteristicas } = imovel;
  if (!Array.isArray(caracteristicas) || !caracteristicas.includes('portaria_24h')) return texto;
  return texto.replace(/(portaria(?: \p{L}+)? )24(?: ?h(?:oras)?(?!\p{L}))?/giu, '$1__');
}

/**
 * Nomes próprios dos dados podem ter número, palavra vetada ou nome de lugar ("Parque das
 * Nações"). Bairro e cidade só casam com a mesma caixa: "do centro" não é o bairro Centro.
 */
function mascarar(texto: string, nomes: readonly unknown[], flags = 'gu') {
  return nomes
    .filter((nome): nome is string => typeof nome === 'string' && nome !== '')
    .sort((a, b) => b.length - a.length)
    .reduce((saida, nome) => {
      const literal = nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return saida.replace(new RegExp(literal, flags), (achado) => '_'.repeat(achado.length));
    }, texto);
}

const semLocal = (texto: string, { imovel }: FatosDoTexto) =>
  mascarar(texto, [imovel.bairro, imovel.cidade]);

const semNomes = (texto: string, nomes: readonly string[]) => mascarar(texto, nomes, 'giu');

function checarNumeros(texto: string, { imovel }: FatosDoTexto) {
  const problemas: { trecho: string; motivo: string }[] = [];
  let anterior = 0;
  for (const m of texto.matchAll(/\d+(?:[.,]\d+)*/g)) {
    const fim = m.index + m[0].length;
    const depois = texto.slice(fim);
    // O 2 de "m2" é unidade.
    if (m[0] === '2' && /\d\s*k?m$/iu.test(texto.slice(0, m.index))) continue;
    const antes = texto
      .slice(anterior, m.index)
      .split(/[!?;\n]|\.(?!\d)/)
      .at(-1)!;
    anterior = fim;
    // Distâncias e tempos são conferidos contra o entorno.
    if (!/R\$\s*$/u.test(antes) && (COMPRIMENTO.test(depois) || TEMPO.test(depois))) continue;
    const campos = camposDo(antes, depois);
    const valor = lerNumero(m[0]);
    const confere = campos.some((campo) => {
      const dado = imovel[campo];
      if (dado == null || dado === '') return false;
      const numero = Number(dado);
      return (
        numero === valor || (campo === 'andar' && -numero === valor && /subsolo/iu.test(antes))
      );
    });
    if (!confere) {
      const alvo = campos.length === 1 ? ` (${ROTULOS[campos[0]!]})` : '';
      const trecho = `${antes.slice(-20)}${m[0]}${depois.slice(0, 15)}`.trim();
      problemas.push({ trecho, motivo: `número ${m[0]} não está nos dados${alvo}` });
    }
  }
  return problemas;
}

function checarCampo(campo: Achado['campo'], texto: string, fatos: FatosDoTexto): Achado[] {
  // `\s` inclui o espaço sem quebra que os valores formatados trazem.
  const limpo = texto.normalize('NFC').replace(/[^\S\n]/g, ' ');
  // Bairro e cidade saem antes de ler o extenso ("Jardim Três Marias"); nos nomes do entorno,
  // a mesma preparação do texto, para continuarem casando.
  const preparar = (valor: string) => emAlgarismos(semLocal(valor, fatos));
  const normal = semPortaria(preparar(limpo), fatos);
  const entorno = (fatos.entorno ?? []).map((item) => ({ ...item, nome: preparar(item.nome) }));
  const nomes = entorno.map((item) => item.nome);
  const achado = (regra: RegraDoTexto, trecho: string, motivo: string): Achado => ({
    regra,
    campo,
    trecho,
    mensagem: `${campo === 'titulo' ? 'Título' : 'Descrição'}: ${motivo}`.slice(0, 300),
  });
  // O superlativo é lido no texto original: "o único" não pode virar "o 1".
  const original = semNomes(
    semLocal(limpo, fatos),
    (fatos.entorno ?? []).map((item) => item.nome),
  );
  return [
    ...checarNumeros(semNomes(normal, nomes), fatos).map((p) =>
      achado('numero', p.trecho, p.motivo),
    ),
    ...checarEntorno(normal, entorno).map((p) =>
      achado('distancia', p.trecho, `${p.motivo} ("${p.trecho}")`),
    ),
    ...[...original.matchAll(SUPERLATIVO)].map(([trecho]) =>
      achado('superlativo', trecho, `"${trecho}" não dá para verificar`),
    ),
  ];
}

/** Nenhum achado: o texto passa. */
export function checarTextoDeIa(
  { titulo, descricao }: { titulo: string; descricao: string },
  fatos: FatosDoTexto,
): Achado[] {
  const limites: [Achado['campo'], string, number, number][] = [
    ['titulo', titulo, TITLE_MIN, TITLE_MAX],
    ['descricao', descricao, 1, DESCRIPTION_MAX],
  ];
  return limites.flatMap(([campo, texto, minimo, maximo]) => {
    const tamanho = texto.trim().length;
    const fora: Achado[] =
      tamanho >= minimo && tamanho <= maximo
        ? []
        : [
            {
              regra: 'limite',
              campo,
              trecho: `${tamanho} caracteres`,
              mensagem: `${campo === 'titulo' ? 'Título' : 'Descrição'}: ${tamanho} caracteres (de ${minimo} a ${maximo})`,
            },
          ];
    return [...fora, ...checarCampo(campo, texto, fatos)];
  });
}
