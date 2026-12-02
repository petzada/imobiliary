// Validação do CRECI (D24, RF-80, RF-90): situação vista pelo painel e a decisão da plataforma,
// que a E16-01 dispara. Sem APIs do Worker.
import {
  ACAO_CRECI_ENVIADO,
  creciReview,
  organization,
  withAdmin,
  type Database,
  type Transaction,
} from '@imobiliary/db';
import {
  ApiException,
  queueMessage,
  type Creci,
  type FnOutput,
  type FnParsed,
  type QueueMessage,
} from '@imobiliary/shared/contracts';
import { desc, eq, sql } from 'drizzle-orm';

export const DIAS_DE_TESTE = 14;
const DIA = 24 * 60 * 60 * 1000;

export { ACAO_CRECI_ENVIADO };

export type SituacaoDoCreci =
  { estado: 'em_validacao' | 'aprovado' } | { estado: 'recusado'; motivo: string };

/** Recusada só enquanto a última decisão for recusa e o CRECI não tiver sido reenviado. */
export async function situacaoDoCreci(
  tx: Transaction,
  org: { id: string; creciValidadoEm: Date | null },
): Promise<SituacaoDoCreci> {
  if (org.creciValidadoEm) return { estado: 'aprovado' };
  const [ultima] = await tx
    .select({
      decisao: creciReview.decisao,
      motivo: creciReview.motivo,
      // Comparado no banco: a data em JavaScript perderia os microssegundos.
      reenviado: sql<boolean>`exists (
        select 1 from audit_log a
        where a.org_id = ${org.id} and a.acao = ${ACAO_CRECI_ENVIADO}
          and a.criado_em > creci_review.criado_em)`,
    })
    .from(creciReview)
    .where(eq(creciReview.orgId, org.id))
    .orderBy(desc(creciReview.criadoEm))
    .limit(1);
  if (ultima?.decisao !== 'recusado' || ultima.reenviado) return { estado: 'em_validacao' };
  return { estado: 'recusado', motivo: ultima.motivo ?? '' };
}

export type PublicarAviso = (
  mensagem: Extract<QueueMessage, { tipo: 'notify.send' }>,
) => Promise<unknown>;

export interface AmbienteDaDecisao {
  /** Login do papel `imobiliary_admin` (docs/db.md). */
  db: Database;
  publicar: PublicarAviso;
  agora?: Date;
}

/**
 * Aprova ou recusa o CRECI, auditado em `audit_log` na mesma transação. Quem chama é a E16-01,
 * depois de `exigirPlataforma`. Com `visto` (o CRECI que a pessoa analisou), a decisão só vale se
 * ele ainda for o do banco. A primeira aprovação libera a vitrine e começa o teste de 14 dias
 * (`beta` entra como ativa, sem teste: E15-02). Repetir a mesma decisão não grava de novo e reenvia
 * o aviso com o mesmo id: é como se recupera uma falha da fila.
 */
export async function decidirCreci(
  { db, publicar, agora = new Date() }: AmbienteDaDecisao,
  { adminId, ipHash, visto }: { adminId: string; ipHash?: string; visto?: Creci },
  decisao: FnParsed<'admin.creciDecide'>,
): Promise<FnOutput<'admin.creciDecide'>> {
  const { orgId } = decisao;
  const motivo = decisao.decisao === 'recusado' ? decisao.motivo : null;
  const acesso = {
    adminId,
    orgId,
    ipHash,
    action: 'creci.decidir',
    target: orgId,
    data: { decisao: decisao.decisao },
  };

  const { revisao, statusConta } = await withAdmin(db, acesso, async (tx) => {
    // A mesma trava da edição do CRECI (`editar.ts`).
    const [org] = await tx
      .select()
      .from(organization)
      .where(eq(organization.id, orgId))
      .for('update');
    if (!org) throw new ApiException('nao_encontrado');
    // Conferido sob a trava: uma troca durante a análise não é decidida sem ser vista.
    if (
      visto &&
      (org.creciNumero !== visto.numero || org.creciUf !== visto.uf || org.creciTipo !== visto.tipo)
    ) {
      throw new ApiException('conflito', 'O CRECI mudou. Confira de novo');
    }
    const situacao = await situacaoDoCreci(tx, org);
    const [ultima] = await tx
      .select()
      .from(creciReview)
      .where(eq(creciReview.orgId, orgId))
      .orderBy(desc(creciReview.criadoEm))
      .limit(1);
    if (ultima && situacao.estado === decisao.decisao && ultima.motivo === motivo) {
      return { revisao: ultima, statusConta: org.statusConta };
    }
    if (situacao.estado === 'aprovado') {
      throw new ApiException('conflito', 'Este CRECI já foi aprovado');
    }

    let statusConta = org.statusConta;
    if (decisao.decisao === 'aprovado') {
      // Quem já saiu da validação uma vez não ganha outro teste.
      const primeira = statusConta === 'em_validacao';
      if (primeira) statusConta = org.beta ? 'ativa' : 'teste';
      await tx
        .update(organization)
        .set({
          creciValidadoEm: agora,
          statusConta,
          ...(statusConta === 'teste' &&
            primeira && { testeTerminaEm: new Date(agora.getTime() + DIAS_DE_TESTE * DIA) }),
        })
        .where(eq(organization.id, orgId));
    }
    const [revisao] = await tx
      .insert(creciReview)
      .values({ orgId, revisorId: adminId, decisao: decisao.decisao, motivo })
      .returning();
    return { revisao: revisao!, statusConta };
  });

  const aviso =
    decisao.decisao === 'aprovado'
      ? ({ modelo: 'creci_aprovado' } as const)
      : ({ modelo: 'creci_recusado', motivo: decisao.motivo } as const);
  try {
    await publicar(
      queueMessage<'notify.send'>(
        'notify.send',
        { destinatario: { tipo: 'gestores', orgId }, aviso },
        { id: `creci-${revisao.id}`, ocorridoEm: revisao.criadoEm.toISOString() },
      ),
    );
  } catch {
    throw new ApiException(
      'servico_indisponivel',
      'Decisão gravada. Repita para enviar o aviso ao corretor',
    );
  }
  return { orgId, statusConta };
}
