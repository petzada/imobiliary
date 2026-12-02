// Roda o conjunto de avaliação (E14-04) contra um `ClienteDeIa`: o gravado no `verify`, o da
// Anthropic no comando próprio. Pedido e leitura são os mesmos da produção. Sem banco.
import {
  type Achado,
  type AiModel,
  type CasoDeAvaliacao,
  checarTextoDeIa,
  type ClienteDeIa,
  custoEmMicroUsd,
  FalhaDaIa,
  lerSaidaDeTexto,
  type PedidoDeIa,
  pedidoDeTexto,
  reservaDoPedido,
} from '@imobiliary/shared/ai';
import type { AiTextResult } from '@imobiliary/shared/contracts';

export { clienteAnthropic } from './anthropic';

/** O que um recurso precisa dizer para ser avaliado. As fotos entram com a E14-03. */
export interface TarefaAvaliada<Caso, Saida> {
  montar(caso: Caso, modelo: AiModel): PedidoDeIa;
  ler(resposta: string): Saida | null;
}

/** E14-02: o entorno e as legendas das fotos entram no pedido, aqui e na produção. */
export const textoAvaliado: TarefaAvaliada<CasoDeAvaliacao, AiTextResult> = {
  montar: (caso, modelo) => pedidoDeTexto(caso.imovel, caso.tom, modelo),
  ler: lerSaidaDeTexto,
};

export type SemResposta = 'recusa' | 'limite' | 'contrato' | 'api' | 'teto';

export interface Execucao<Caso, Saida> {
  caso: Caso;
  saida: Saida | null;
  motivo?: SemResposta;
}

interface Opcoes<Caso, Saida> {
  casos: readonly Caso[];
  tarefa: TarefaAvaliada<Caso, Saida>;
  cliente: (caso: Caso) => ClienteDeIa;
  modelo: AiModel;
  /** Nenhuma chamada é feita se o pior caso dela passar deste gasto. */
  tetoMicroUsd: number;
}

/** Pior caso da rodada inteira, para mostrar antes de gastar. */
export const reservaDaRodada = <Caso, Saida>(
  casos: readonly Caso[],
  tarefa: TarefaAvaliada<Caso, Saida>,
  modelo: AiModel,
) => casos.reduce((total, caso) => total + reservaDoPedido(tarefa.montar(caso, modelo)), 0);

/** Um caso por vez e sem repetição: falha conta contra o modelo. */
export async function rodarCasos<Caso, Saida>(opcoes: Opcoes<Caso, Saida>) {
  const { casos, tarefa, cliente, modelo, tetoMicroUsd } = opcoes;
  const execucoes: Execucao<Caso, Saida>[] = [];
  let custoMicroUsd = 0;
  for (const caso of casos) {
    const pedido = tarefa.montar(caso, modelo);
    const reserva = reservaDoPedido(pedido);
    if (custoMicroUsd + reserva > tetoMicroUsd) {
      execucoes.push({ caso, saida: null, motivo: 'teto' });
      continue;
    }
    try {
      const resposta = await cliente(caso).gerar(pedido);
      custoMicroUsd += custoEmMicroUsd(resposta.usos);
      const saida = resposta.parada === 'fim' ? tarefa.ler(resposta.texto) : null;
      const motivo = resposta.parada === 'fim' ? 'contrato' : resposta.parada;
      execucoes.push({ caso, saida, ...(!saida && { motivo }) });
    } catch (erro) {
      if (!(erro instanceof FalhaDaIa)) throw erro;
      if (erro.cobranca === 'talvez') custoMicroUsd += reserva;
      execucoes.push({ caso, saida: null, motivo: 'api' });
    }
  }
  return { execucoes, custoMicroUsd };
}

/** E14-02: no mínimo 90% dos textos passam sem retoque. */
export const META_DE_TEXTOS_LIMPOS = 0.9;

export function avaliarTextos(execucoes: readonly Execucao<CasoDeAvaliacao, AiTextResult>[]) {
  const casos = execucoes.map(({ caso, saida, motivo }) => ({
    id: caso.id,
    saida,
    motivo,
    achados: saida ? checarTextoDeIa(saida, caso) : ([] as Achado[]),
  }));
  const respondidos = casos.filter((c) => c.saida).length;
  const limpos = casos.filter((c) => c.saida && c.achados.length === 0).length;
  const porRegra = { numero: 0, distancia: 0, superlativo: 0, limite: 0 };
  for (const caso of casos) for (const { regra } of caso.achados) porRegra[regra] += 1;
  // Número ou distância inventados reprovam sozinhos (PRD §16, CDC art. 37).
  const aprovado =
    porRegra.numero === 0 &&
    porRegra.distancia === 0 &&
    limpos >= casos.length * META_DE_TEXTOS_LIMPOS;
  return { casos, respondidos, limpos, porRegra, aprovado };
}
export type AvaliacaoDeTextos = ReturnType<typeof avaliarTextos>;
