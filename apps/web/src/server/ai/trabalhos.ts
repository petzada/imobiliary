// `ai.*`: pede os trabalhos (grava `ai_job` e publica na fila) e mostra o uso do mês. Quem chama a
// IA é só o Worker de filas (`apps/jobs/src/ai`). Sem APIs do Worker: os testes rodam este código.
import { aiJob, listing, type Transaction } from '@imobiliary/db';
import {
  chaveDoOrcamento,
  DEFAULT_AI_MODEL,
  emAlerta,
  gravarErro,
  janelaDoMes,
  lerRegistro,
  MENSAGEM_LIMITE_DE_TEXTOS,
  MENSAGEM_TETO,
  microDeUsd,
  paraAiJob,
  TETO_MICRO_USD,
  trabalhoPerdido,
  usdEmCentavos,
} from '@imobiliary/shared/ai';
import {
  type AccountStatus,
  AI_ORG_MONTHLY_CAP_USD,
  AI_TEXTS_PER_SEAT_MONTH,
  type AiTone,
  ApiException,
  type FnOutput,
  type FnParsed,
  queueMessage,
  type QueueMessage,
} from '@imobiliary/shared/contracts';
import { and, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';

/** O recorte do contexto de membro (E09-02) que a IA usa: organização e usuário vêm da sessão. */
export interface ContextoDeIa {
  orgId: string;
  userId: string;
  statusConta: AccountStatus;
  /** Transação com o contexto do RLS da organização. */
  noBanco: <T>(run: (tx: Transaction) => Promise<T>) => Promise<T>;
}

type MensagemDeIa = Extract<QueueMessage, { tipo: 'ai.text' | 'ai.photos' }>;
export type PublicarNaFila = (mensagem: MensagemDeIa) => Promise<unknown>;

const TRABALHOS_NA_TELA = 20;

/** Textos do assento (pessoa) e gasto da organização no mês. Texto que falhou não conta. */
async function usoDoMes(tx: Transaction, { orgId, userId }: ContextoDeIa, agora: Date) {
  const { inicio, fim } = janelaDoMes(agora);
  const [soma] = await tx
    .select({
      textos: sql<number>`count(*) filter (where ${aiJob.tipo} = 'texto' and ${aiJob.userId} = ${userId} and ${aiJob.status} <> 'erro')::int`,
      usd: sql<string>`coalesce(sum(${aiJob.custoEstimado}), 0)`,
    })
    .from(aiJob)
    .where(and(eq(aiJob.orgId, orgId), gte(aiJob.criadoEm, inicio), lt(aiJob.criadoEm, fim)));
  return { textos: soma!.textos, gasto: microDeUsd(soma!.usd) };
}

const marcarIndisponivel = (tx: Transaction, jobId: string) =>
  tx
    .update(aiJob)
    .set({ status: 'erro', erro: gravarErro('servico_indisponivel'), concluidoEm: new Date() })
    .where(and(eq(aiJob.id, jobId), inArray(aiJob.status, ['pendente', 'processando'])));

interface Pedido {
  tipo: 'texto' | 'fotos';
  listingId: string;
  tom?: AiTone;
}

async function pedir(contexto: ContextoDeIa, publicar: PublicarNaFila, pedido: Pedido) {
  const { orgId, userId, statusConta, noBanco } = contexto;
  if (statusConta === 'suspensa' || statusConta === 'cancelada') {
    throw new ApiException('conta_inativa');
  }
  const { tipo, listingId, tom } = pedido;

  const { linha, novo } = await noBanco(async (tx) => {
    // Mesma trava das filas: dois pedidos ao mesmo tempo não passam juntos pelo limite.
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${chaveDoOrcamento(orgId)}, 0))`,
    );
    const [imovel] = await tx
      .select({ id: listing.id })
      .from(listing)
      .where(and(eq(listing.id, listingId), isNull(listing.excluidoEm)));
    if (!imovel) throw new ApiException('nao_encontrado');

    const agora = new Date();
    const abertos = await tx
      .select()
      .from(aiJob)
      .where(
        and(
          eq(aiJob.listingId, listingId),
          eq(aiJob.tipo, tipo),
          inArray(aiJob.status, ['pendente', 'processando']),
        ),
      );
    // Clique repetido devolve o mesmo trabalho; o perdido é encerrado e dá lugar a outro.
    const emAndamento = abertos.find(
      (a) => !trabalhoPerdido(a, agora) && lerRegistro(a.resultado).tom === tom,
    );
    if (emAndamento) return { linha: emAndamento, novo: false };
    for (const aberto of abertos.filter((a) => trabalhoPerdido(a, agora))) {
      await marcarIndisponivel(tx, aberto.id);
    }

    const uso = await usoDoMes(tx, contexto, agora);
    if (tipo === 'texto' && uso.textos >= AI_TEXTS_PER_SEAT_MONTH) {
      throw new ApiException('limite_ia', MENSAGEM_LIMITE_DE_TEXTOS);
    }
    // Aqui só barra quem já bateu no teto; a conta exata, com reserva, é das filas.
    if (uso.gasto >= TETO_MICRO_USD) throw new ApiException('limite_ia', MENSAGEM_TETO);

    const [criado] = await tx
      .insert(aiJob)
      .values({
        orgId,
        userId,
        listingId,
        tipo,
        // As filas gravam o modelo configurado nelas ao chamar a IA.
        modelo: DEFAULT_AI_MODEL,
        resultado: { tom, tentativas: 0 },
      })
      .returning();
    return { linha: criado!, novo: true };
  });

  if (novo) {
    const dados = { orgId, listingId, jobId: linha.id };
    const meta = { id: linha.id, ocorridoEm: linha.criadoEm.toISOString() };
    try {
      const evento = tipo === 'texto' ? 'ai.text' : 'ai.photos';
      await publicar(queueMessage<'ai.text' | 'ai.photos'>(evento, dados, meta));
    } catch {
      await noBanco((tx) => marcarIndisponivel(tx, linha.id));
      throw new ApiException('servico_indisponivel');
    }
  }
  return paraAiJob(linha);
}

export async function gerarTexto(
  contexto: ContextoDeIa,
  { listingId, tom }: FnParsed<'ai.generateText'>,
  publicar: PublicarNaFila,
) {
  const trabalho = await pedir(contexto, publicar, { tipo: 'texto', listingId, tom });
  return trabalho as FnOutput<'ai.generateText'>;
}

export async function analisarFotos(
  contexto: ContextoDeIa,
  { listingId }: FnParsed<'ai.analyzePhotos'>,
  publicar: PublicarNaFila,
) {
  const trabalho = await pedir(contexto, publicar, { tipo: 'fotos', listingId });
  return trabalho as FnOutput<'ai.analyzePhotos'>;
}

export function consultarUso(
  contexto: ContextoDeIa,
  { listingId }: FnParsed<'ai.usage'>,
): Promise<FnOutput<'ai.usage'>> {
  return contexto.noBanco(async (tx) => {
    const agora = new Date();
    const { textos, gasto } = await usoDoMes(tx, contexto, agora);
    const linhas = listingId
      ? await tx
          .select()
          .from(aiJob)
          .where(eq(aiJob.listingId, listingId))
          .orderBy(desc(aiJob.criadoEm))
          .limit(TRABALHOS_NA_TELA)
      : [];
    return {
      textos: { usados: textos, limite: AI_TEXTS_PER_SEAT_MONTH },
      custoUsd: { usado: usdEmCentavos(gasto), teto: AI_ORG_MONTHLY_CAP_USD },
      alerta: emAlerta(gasto),
      trabalhos: linhas.map((linha) => paraAiJob({ ...linha, listingId: listingId! }, agora)),
    };
  });
}
