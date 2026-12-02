// Limites da D27: 100 textos por assento no mês, teto de US$ 3 por organização no mês e alerta
// interno a 80%. O gasto é a soma de `ai_job.custo_estimado`, reservas em andamento incluídas.
import { AI_ORG_MONTHLY_CAP_USD, AI_TEXTS_PER_SEAT_MONTH } from '../contracts';

export const TETO_MICRO_USD = AI_ORG_MONTHLY_CAP_USD * 1_000_000;
export const ALERTA_MICRO_USD = TETO_MICRO_USD * 0.8;

export const MENSAGEM_LIMITE_DE_TEXTOS = `Você usou as ${AI_TEXTS_PER_SEAT_MONTH} gerações de texto deste mês. Elas voltam no dia 1º`;
export const MENSAGEM_TETO = 'O limite de IA da conta acabou neste mês. Ele volta no dia 1º';
export const MENSAGEM_SEM_RESPOSTA = 'A IA não conseguiu responder. Tente de novo';

/** Tentativas de um trabalho antes de virar erro. */
export const MAX_TENTATIVAS = 3;
/** Posse de uma tentativa: maior que o tempo limite da API. Vencida, outra entrega assume. */
export const POSSE_MS = 2 * 60_000;
/** Trabalho aberto há mais que isto é dado como perdido: a tela pode pedir outro. */
export const PRAZO_DO_TRABALHO_MS = 15 * 60_000;

/** São Paulo, sem horário de verão desde 2019. */
const FUSO_MS = 3 * 60 * 60_000;

/** Mês civil de São Paulo que contém `instante`: `[inicio, fim)`. */
export function janelaDoMes(instante: Date) {
  const local = new Date(instante.getTime() - FUSO_MS);
  const ano = local.getUTCFullYear();
  const mes = local.getUTCMonth();
  return {
    inicio: new Date(Date.UTC(ano, mes, 1) + FUSO_MS),
    fim: new Date(Date.UTC(ano, mes + 1, 1) + FUSO_MS),
    /** `2026-12` */
    mes: `${ano}-${String(mes + 1).padStart(2, '0')}`,
  };
}

export const cabeNoTeto = (gasto: number, reserva: number) => gasto + reserva <= TETO_MICRO_USD;
export const emAlerta = (gasto: number) => gasto >= ALERTA_MICRO_USD;

/** `numeric` do Postgres (texto) ou número em dólares → milionésimos de dólar. */
export const microDeUsd = (usd: string | number) => Math.round(Number(usd) * 1_000_000);
export const usdDeMicro = (micro: number) => micro / 1_000_000;
/** O contrato mostra centavos; para cima, para o gasto nunca parecer menor. */
export const usdEmCentavos = (micro: number) => Math.ceil(micro / 10_000) / 100;

/** Trava (`pg_advisory_xact_lock`) que põe em fila quem confere e gasta o limite da organização. */
export const chaveDoOrcamento = (orgId: string) => `ai-orcamento:${orgId}`;

export interface GastoDaOrganizacao {
  orgId: string;
  nome: string;
  textos: number;
  /** Soma de `custo_estimado` no mês, como o banco devolve. */
  custoUsd: string | number;
}

/** Corpo de `admin.aiCosts` (E16-05) a partir das somas por organização. */
export function resumirCustos(mes: string, linhas: readonly GastoDaOrganizacao[]) {
  const gastos = linhas.map((linha) => ({ ...linha, micro: microDeUsd(linha.custoUsd) }));
  return {
    mes,
    totalUsd: usdEmCentavos(gastos.reduce((total, g) => total + g.micro, 0)),
    organizacoes: gastos
      .toSorted((a, b) => b.micro - a.micro)
      .map(({ orgId, nome, textos, micro }) => ({
        orgId,
        nome,
        textos,
        custoUsd: usdEmCentavos(micro),
        alerta: emAlerta(micro),
      })),
  };
}
