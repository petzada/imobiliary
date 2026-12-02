// Fila de validação do CRECI (D24, RF-90): a mesma regra para o admin (E16-01) e para o alerta de
// prazo (apps/jobs). Sem APIs de Node: roda nos Workers.
import type { Creci, OrgType } from '@imobiliary/shared/contracts';
import { and, asc, isNotNull, isNull, sql } from 'drizzle-orm';

import type { Transaction } from './access';
import { organization } from './schema';

/** CRECI informado de novo (corrigido ou reenviado): a conta volta para a fila (§7.3). */
export const ACAO_CRECI_ENVIADO = 'org.creci_enviado';

const DIA = 24 * 60 * 60 * 1000;
/** São Paulo é UTC−3 o ano todo (sem horário de verão desde 2019). */
const FUSO = 3 * 60 * 60 * 1000;

const fimDeSemana = (local: number) => [0, 6].includes(new Date(local).getUTCDay());

/**
 * Fim do prazo de 1 dia útil (D24): 24 horas contadas só de segunda a sexta, no horário de São
 * Paulo. Feriado conta como dia útil (o alerta chega antes, nunca depois).
 */
export function prazoDoCreci(entrada: Date): Date {
  let local = entrada.getTime() - FUSO;
  // Entrou no fim de semana: conta a partir da segunda às 0h.
  while (fimDeSemana(local)) local = (Math.floor(local / DIA) + 1) * DIA;
  local += DIA;
  while (fimDeSemana(local)) local += DIA;
  return new Date(local + FUSO);
}

export const creciAtrasado = (entrada: Date, agora: Date): boolean => agora > prazoDoCreci(entrada);

export interface ItemDaFilaDoCreci {
  orgId: string;
  nome: string;
  tipo: OrgType;
  creci: Creci;
  /** Último envio do CRECI ou, sem ele, a criação da organização. */
  solicitadoEm: Date;
}

/**
 * Organizações aguardando decisão, da mais antiga para a mais nova: CRECI sem validação e sem
 * recusa em aberto. Traz o que o RLS do contexto alcança: todas com `withAdmin`, a própria com
 * `withJob`.
 */
export async function filaDoCreci(tx: Transaction): Promise<ItemDaFilaDoCreci[]> {
  const solicitado = sql`coalesce((
    select max(a.criado_em) from audit_log a
    where a.org_id = ${organization.id} and a.acao = ${ACAO_CRECI_ENVIADO}
  ), ${organization.criadoEm})`;
  // Recusa em aberto: a última decisão foi recusa e o CRECI não foi reenviado depois dela.
  const recusado = sql`coalesce((
    select r.decisao = 'recusado' and not exists (
      select 1 from audit_log a
      where a.org_id = r.org_id and a.acao = ${ACAO_CRECI_ENVIADO} and a.criado_em > r.criado_em)
    from creci_review r where r.org_id = ${organization.id}
    order by r.criado_em desc limit 1
  ), false)`;

  const linhas = await tx
    .select({
      orgId: organization.id,
      nome: organization.nome,
      tipo: organization.tipo,
      numero: organization.creciNumero,
      uf: organization.creciUf,
      creciTipo: organization.creciTipo,
      solicitadoMs: sql<number>`extract(epoch from ${solicitado}) * 1000`.mapWith(Number),
    })
    .from(organization)
    .where(
      and(
        isNull(organization.creciValidadoEm),
        isNotNull(organization.creciNumero),
        isNotNull(organization.creciUf),
        isNotNull(organization.creciTipo),
        sql`not ${recusado}`,
      ),
    )
    .orderBy(asc(solicitado), asc(organization.id));

  return linhas.map(({ orgId, nome, tipo, numero, uf, creciTipo, solicitadoMs }) => ({
    orgId,
    nome,
    tipo,
    creci: { numero: numero!, uf: uf as Creci['uf'], tipo: creciTipo! },
    solicitadoEm: new Date(Math.floor(solicitadoMs)),
  }));
}
