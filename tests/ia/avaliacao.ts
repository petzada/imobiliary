// Roda o conjunto e escreve o relatório. Sem opção `real`, usa a IA gravada e o relatório sai
// sempre igual para o mesmo código: o `verify` compara com o arquivo versionado.
import { createHash } from 'node:crypto';
import {
  clienteAnthropic,
  avaliarTextos,
  type AvaliacaoDeTextos,
  META_DE_TEXTOS_LIMPOS,
  reservaDaRodada,
  rodarCasos,
  textoAvaliado,
} from '@imobiliary/jobs/ai/avaliacao';
import {
  AI_MODELS,
  type AiModel,
  avaliarFotos,
  DEFAULT_AI_MODEL,
  META_DE_ACERTO_DE_COMODO,
  MODELO_DE_RECUSA,
  PRECOS,
  usdDeMicro,
} from '@imobiliary/shared/ai';
import { clienteDeReferencia, type Conjunto, fotosDeReferencia, fotosEsperadas } from './conjunto';

/** Muda quando muda o que vai ao modelo (prompt, campos), os modelos, os preços ou o conjunto. */
export function impressao({ casos, fotos }: Conjunto): string {
  const dados = {
    pedidos: AI_MODELS.map((modelo) => casos.map((caso) => textoAvaliado.montar(caso, modelo))),
    padrao: DEFAULT_AI_MODEL,
    recusa: MODELO_DE_RECUSA,
    precos: PRECOS,
    casos,
    fotos: [...fotos],
  };
  return createHash('sha256').update(JSON.stringify(dados)).digest('hex').slice(0, 16);
}

const porcento = (parte: number, todo: number) =>
  todo === 0 ? '—' : `${((100 * parte) / todo).toFixed(1).replace('.', ',')}%`;
const tabela = (linhas: [string, string | number][]) =>
  ['| Medida | Valor |', '|---|---|', ...linhas.map(([a, b]) => `| ${a} | ${b} |`)].join('\n');

function secaoDeTexto(avaliacao: AvaliacaoDeTextos) {
  const { casos, respondidos, limpos, porRegra, aprovado } = avaliacao;
  const problemas = casos.flatMap((caso) => [
    ...(caso.saida ? [] : [`- ${caso.id}: sem resposta (${caso.motivo})`]),
    ...caso.achados.map((a) => `- ${caso.id}: ${a.mensagem} — \`${a.trecho}\``),
  ]);
  return [
    '## Texto do anúncio',
    tabela([
      ['Imóveis', casos.length],
      ['Respondidos', respondidos],
      ['Sem nenhum achado', `${limpos} (${porcento(limpos, casos.length)})`],
      ['Números fora dos dados', porRegra.numero],
      ['Distâncias, tempos e proximidade', porRegra.distancia],
      ['Superlativos', porRegra.superlativo],
      ['Fora do tamanho', porRegra.limite],
      [
        `Resultado (0 número ou distância fora; ≥ ${META_DE_TEXTOS_LIMPOS * 100}% sem achado)`,
        aprovado ? 'APROVADO' : 'REPROVADO',
      ],
    ]),
    '### Casos com problema',
    problemas.join('\n') || 'Nenhum.',
  ].join('\n\n');
}

/** Até a E14-03 não há prompt de fotos: aqui se prova o avaliador com o próprio gabarito. */
function secaoDeFotos(conjunto: Conjunto) {
  const comFotos = conjunto.casos.filter((caso) => caso.fotos.length > 0);
  const lista = comFotos.map((caso) => {
    const esperadas = fotosEsperadas(caso, conjunto);
    return { id: caso.id, ...avaliarFotos(fotosDeReferencia(esperadas), esperadas) };
  });
  const soma = (
    campo: 'fotos' | 'comodosCertos' | 'flagsEsperadas' | 'flagsAchadas' | 'flagsAMais',
  ) => lista.reduce((total, item) => total + item[campo], 0);
  const problemas = lista.flatMap((item) => item.problemas.map((p) => `- ${item.id}: ${p}`));
  const aprovado =
    problemas.length === 0 && soma('comodosCertos') >= soma('fotos') * META_DE_ACERTO_DE_COMODO;
  const texto = [
    '## Fotos inteligentes',
    'O prompt das fotos é da E14-03. Por ora a resposta é o próprio gabarito: mede o avaliador, não um modelo.',
    tabela([
      ['Imóveis com fotos', comFotos.length],
      ['Fotos de exemplo distintas', conjunto.fotos.size],
      ['Fotos classificadas', soma('fotos')],
      ['Acerto de cômodo', porcento(soma('comodosCertos'), soma('fotos'))],
      ['Sinalizações achadas', `${soma('flagsAchadas')} de ${soma('flagsEsperadas')}`],
      ['Sinalizações a mais', soma('flagsAMais')],
      ['Resultado do autoteste', aprovado ? 'APROVADO' : 'REPROVADO'],
    ]),
    ...(problemas.length ? [problemas.join('\n')] : []),
  ].join('\n\n');
  return { texto, aprovado };
}

export interface OpcoesDeAvaliacao {
  /** Chama a API da Anthropic e é cobrado. */
  real?: { chave: string; modelo: AiModel; tetoUsd: number; quando: Date; fetch?: typeof fetch };
}

export async function avaliar(conjunto: Conjunto, { real }: OpcoesDeAvaliacao = {}) {
  const modelo = real?.modelo ?? DEFAULT_AI_MODEL;
  const api = real && clienteAnthropic(real.chave, real.fetch && { fetch: real.fetch });
  const rodada = await rodarCasos({
    casos: conjunto.casos,
    tarefa: textoAvaliado,
    cliente: api ? () => api : clienteDeReferencia,
    modelo,
    tetoMicroUsd: real ? real.tetoUsd * 1_000_000 : Number.MAX_SAFE_INTEGER,
  });
  const textos = avaliarTextos(rodada.execucoes);
  const fotos = real ? null : secaoDeFotos(conjunto);
  const prompt = textoAvaliado.montar(conjunto.casos[0]!, modelo).promptVersao;
  const identificacao: [string, string][] = [
    ['Prompt do texto', prompt],
    ['Modelo', modelo],
    ['Impressão (prompt, modelos e conjunto)', impressao(conjunto)],
    ...(real
      ? ([
          ['Rodada em', real.quando.toISOString()],
          ['Custo estimado', `US$ ${usdDeMicro(rodada.custoMicroUsd).toFixed(6)}`],
        ] as [string, string][])
      : []),
  ];
  const respostas = textos.casos.map(
    (c) => `### ${c.id}\n\n${c.saida ? `**${c.saida.titulo}**\n\n${c.saida.descricao}` : '—'}`,
  );
  const relatorio = [
    `# Avaliação da IA — ${real ? 'modelo real' : 'IA gravada'}`,
    'Gerado por `pnpm --filter @imobiliary/tests ia:avaliar` (`ia:avaliar:real` chama o modelo). Não edite.',
    real
      ? 'Respostas do modelo, para a revisão humana (edição grande: mais de 30% dos caracteres).'
      : 'A IA gravada devolve as respostas de referência do conjunto: prova o pedido, a leitura e os avaliadores, não a qualidade do modelo. PR que troca prompt ou modelo anexa também o relatório do modelo real.',
    tabela(identificacao),
    secaoDeTexto(textos),
    fotos?.texto ?? '## Fotos inteligentes\n\nSem rodada real até a E14-03.',
    ...(real ? ['## Respostas', ...respostas] : []),
  ].join('\n\n');
  return { relatorio: `${relatorio}\n`, aprovado: textos.aprovado && (fotos?.aprovado ?? true) };
}

/** Pior caso em dólares de uma rodada real com este modelo. */
export const piorCasoUsd = ({ casos }: Conjunto, modelo: AiModel) =>
  usdDeMicro(reservaDaRodada(casos, textoAvaliado, modelo));
