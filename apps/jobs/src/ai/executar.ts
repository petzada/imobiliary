// Um trabalho de IA, do `ai_job` ao resultado, sem estourar o teto (D27):
// 1. numa transação, sob a trava da organização, reserva o pior caso do pedido em
//    `custo_estimado`; se não couber no teto do mês, o trabalho termina sem chamar a API;
// 2. chama a API fora de transação;
// 3. troca a reserva pelo custo real, somando ao que tentativas anteriores já gastaram.
// Entrega repetida da fila não repete trabalho encerrado; com outra tentativa em andamento,
// fica para depois.
import { aiJob, auditLog, type Database, type Transaction, withJob } from '@imobiliary/db';
import {
  type AiModel,
  cabeNoTeto,
  chaveDoOrcamento,
  type ClienteDeIa,
  custoEmMicroUsd,
  emAlerta,
  FalhaDaIa,
  gravarErro,
  janelaDoMes,
  lerRegistro,
  MAX_TENTATIVAS,
  MENSAGEM_SEM_RESPOSTA,
  MENSAGEM_TETO,
  microDeUsd,
  type PedidoDeIa,
  POSSE_MS,
  reservaDoPedido,
  usdDeMicro,
} from '@imobiliary/shared/ai';
import type { ErrorCode } from '@imobiliary/shared/contracts';
import { and, eq, gte, lt, sql } from 'drizzle-orm';
import type { Tarefa } from './tarefas';

export interface Dependencias {
  /** Login do papel `imobiliary_jobs`. */
  db: Database;
  cliente: ClienteDeIa | undefined;
  modelo: AiModel;
  tarefa: Tarefa;
  agora?: () => Date;
}

/** Primeira vez no mês em que a organização passa de 80% do teto. */
export interface AlertaDeGasto {
  mes: string;
  gastoUsd: number;
}

export interface Desfecho {
  fim: 'concluido' | 'erro' | 'ignorado' | 'adiado';
  /** Em `adiado`: quando a mensagem deve voltar. */
  segundos?: number;
  falha?: FalhaDaIa;
  alerta?: AlertaDeGasto;
}

interface Reservado {
  pedido: PedidoDeIa;
  cliente: ClienteDeIa;
  reserva: number;
  tentativa: number;
  criadoEm: Date;
}

interface Chamada {
  /** Em milionésimos de dólar: o real, ou a própria reserva quando não se sabe. */
  custo: number;
  tokensEntrada: number;
  tokensSaida: number;
  /** Sem ele, a tentativa falhou. */
  resultado?: object;
  falha?: FalhaDaIa;
}

const REPETIR_EM_SEGUNDOS = 30;
const ACAO_DE_ALERTA = 'ia.alerta_de_gasto';

/** Trava a organização e a linha: quem confere e gasta o teto faz fila aqui. */
async function abrir(tx: Transaction, orgId: string, jobId: string) {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${chaveDoOrcamento(orgId)}, 0))`,
  );
  const [linha] = await tx
    .select()
    .from(aiJob)
    .where(and(eq(aiJob.id, jobId), eq(aiJob.orgId, orgId)))
    .for('update');
  return linha;
}

async function gastoDoMes(tx: Transaction, orgId: string, instante: Date) {
  const { inicio, fim } = janelaDoMes(instante);
  const [soma] = await tx
    .select({ usd: sql<string>`coalesce(sum(${aiJob.custoEstimado}), 0)` })
    .from(aiJob)
    .where(and(eq(aiJob.orgId, orgId), gte(aiJob.criadoEm, inicio), lt(aiJob.criadoEm, fim)));
  return microDeUsd(soma!.usd);
}

/** Um registro por organização e mês em `audit_log`: é o alerta interno. */
async function registrarAlerta(tx: Transaction, orgId: string, instante: Date) {
  const gasto = await gastoDoMes(tx, orgId, instante);
  if (!emAlerta(gasto)) return undefined;
  const { mes } = janelaDoMes(instante);
  const [anterior] = await tx
    .select({ id: auditLog.id })
    .from(auditLog)
    .where(
      and(eq(auditLog.orgId, orgId), eq(auditLog.acao, ACAO_DE_ALERTA), eq(auditLog.alvo, mes)),
    )
    .limit(1);
  if (anterior) return undefined;
  const alerta: AlertaDeGasto = { mes, gastoUsd: usdDeMicro(gasto) };
  await tx
    .insert(auditLog)
    .values({ orgId, acao: ACAO_DE_ALERTA, alvo: mes, dados: { ...alerta } });
  return alerta;
}

async function chamar({ pedido, cliente, reserva }: Reservado, tarefa: Tarefa): Promise<Chamada> {
  try {
    const resposta = await cliente.gerar(pedido);
    const soma = (campo: 'entrada' | 'saida') => resposta.usos.reduce((n, u) => n + u[campo], 0);
    const resultado = resposta.parada === 'fim' ? tarefa.ler(resposta.texto) : null;
    return {
      custo: custoEmMicroUsd(resposta.usos),
      tokensEntrada: soma('entrada'),
      tokensSaida: soma('saida'),
      ...(resultado && { resultado }),
    };
  } catch (erro) {
    const falha = erro instanceof FalhaDaIa ? erro : new FalhaDaIa('talvez', true);
    const custo = falha.cobranca === 'nao' ? 0 : reserva;
    return { custo, tokensEntrada: 0, tokensSaida: 0, falha };
  }
}

export async function executarTrabalho(
  deps: Dependencias,
  { orgId, jobId }: { orgId: string; jobId: string },
): Promise<Desfecho> {
  const { db, tarefa, agora = () => new Date() } = deps;
  const naOrganizacao = <T>(run: (tx: Transaction) => Promise<T>) => withJob(db, { orgId }, run);

  const posse = await naOrganizacao(async (tx): Promise<Reservado | Desfecho> => {
    const linha = await abrir(tx, orgId, jobId);
    if (
      linha?.tipo !== tarefa.tipo ||
      (linha.status !== 'pendente' && linha.status !== 'processando')
    ) {
      return { fim: 'ignorado' };
    }
    const registro = lerRegistro(linha.resultado);
    const instante = agora();
    const restante = Date.parse(registro.posseAte ?? '') - instante.getTime();
    if (linha.status === 'processando' && restante > 0) {
      return { fim: 'adiado', segundos: Math.ceil(restante / 1000) };
    }
    const encerrar = async (code: ErrorCode, message?: string): Promise<Desfecho> => {
      await tx
        .update(aiJob)
        .set({ status: 'erro', erro: gravarErro(code, message), concluidoEm: instante })
        .where(eq(aiJob.id, jobId));
      return { fim: 'erro', alerta: await registrarAlerta(tx, orgId, linha.criadoEm) };
    };
    if (registro.tentativas >= MAX_TENTATIVAS) {
      return encerrar('servico_indisponivel', MENSAGEM_SEM_RESPOSTA);
    }
    if (!deps.cliente) return encerrar('servico_indisponivel');
    if (!linha.listingId) return encerrar('nao_encontrado');
    const { listingId } = linha;
    const pedido = await tarefa.montar(tx, { listingId, registro }, deps.modelo);
    if ('erro' in pedido) return encerrar(pedido.erro);

    const reserva = reservaDoPedido(pedido);
    if (!cabeNoTeto(await gastoDoMes(tx, orgId, linha.criadoEm), reserva)) {
      return encerrar('limite_ia', MENSAGEM_TETO);
    }
    const tentativa = registro.tentativas + 1;
    const posseAte = new Date(instante.getTime() + POSSE_MS).toISOString();
    await tx
      .update(aiJob)
      .set({
        status: 'processando',
        modelo: pedido.modelo,
        promptVersao: pedido.promptVersao,
        custoEstimado: sql`${aiJob.custoEstimado} + ${usdDeMicro(reserva)}::numeric`,
        resultado: { ...registro, tentativas: tentativa, posseAte },
      })
      .where(eq(aiJob.id, jobId));
    return { pedido, cliente: deps.cliente, reserva, tentativa, criadoEm: linha.criadoEm };
  });
  if ('fim' in posse) return posse;

  const chamada = await chamar(posse, tarefa);
  const { resultado, falha } = chamada;

  return naOrganizacao(async (tx): Promise<Desfecho> => {
    const linha = await abrir(tx, orgId, jobId);
    if (!linha) return { fim: 'ignorado', falha };
    const registro = { ...lerRegistro(linha.resultado), posseAte: undefined };
    const aberto = linha.status === 'pendente' || linha.status === 'processando';
    // Tentativa que perdeu a posse só acerta o custo, a menos que tenha trazido o resultado.
    const decide = aberto && (resultado !== undefined || registro.tentativas === posse.tentativa);
    const repetir = !resultado && !!falha?.temporaria && posse.tentativa < MAX_TENTATIVAS;
    const status = resultado ? 'concluido' : repetir ? 'pendente' : 'erro';
    const situacao = {
      status,
      resultado: resultado ? { ...registro, saida: resultado } : registro,
      erro: status === 'erro' ? gravarErro('servico_indisponivel', MENSAGEM_SEM_RESPOSTA) : null,
      concluidoEm: repetir ? null : agora(),
    } as const;
    const acerto = usdDeMicro(chamada.custo - posse.reserva);
    await tx
      .update(aiJob)
      .set({
        custoEstimado: sql`${aiJob.custoEstimado} + ${acerto}::numeric`,
        tokensEntrada: sql`${aiJob.tokensEntrada} + ${chamada.tokensEntrada}`,
        tokensSaida: sql`${aiJob.tokensSaida} + ${chamada.tokensSaida}`,
        ...(decide && situacao),
      })
      .where(eq(aiJob.id, jobId));
    const alerta = await registrarAlerta(tx, orgId, posse.criadoEm);
    if (!decide) return { fim: 'ignorado', falha, alerta };
    if (repetir) {
      return { fim: 'adiado', segundos: REPETIR_EM_SEGUNDOS * posse.tentativa, falha, alerta };
    }
    return { fim: resultado ? 'concluido' : 'erro', falha, alerta };
  });
}
