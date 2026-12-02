// `subscription` e `invoice` são o espelho do Asaas (§11.1): o que se grava aqui é sempre o estado
// que o Asaas informa agora, só pelo papel de jobs (`docs/db.md`).
import { invoice, subscription, type Transaction } from '@imobiliary/db';
import type {
  InvoiceStatus,
  PaymentMethod,
  SubscriptionStatus,
} from '@imobiliary/shared/contracts';
import { and, eq, isNull, or, sql } from 'drizzle-orm';

import {
  somarCiclo,
  type AssinaturaAsaas,
  type CobrancaAsaas,
  type NotaAsaas,
  type TipoDeCobranca,
} from './asaas/gateway';

export const TIPO_DA_FORMA = {
  pix: 'PIX',
  boleto: 'BOLETO',
  cartao: 'CREDIT_CARD',
} as const satisfies Record<PaymentMethod, TipoDeCobranca>;

export const formaDe = (tipo: string): PaymentMethod | null =>
  (Object.keys(TIPO_DA_FORMA) as PaymentMethod[]).find((f) => TIPO_DA_FORMA[f] === tipo) ?? null;

const SITUACOES: Record<string, InvoiceStatus> = {
  OVERDUE: 'vencida',
  DUNNING_REQUESTED: 'vencida',
  CONFIRMED: 'paga',
  RECEIVED: 'paga',
  RECEIVED_IN_CASH: 'paga',
  DUNNING_RECEIVED: 'paga',
  // Estorno só pedido e contestação já ganha: o dinheiro ainda conta como pago.
  REFUND_REQUESTED: 'paga',
  REFUND_IN_PROGRESS: 'paga',
  AWAITING_CHARGEBACK_REVERSAL: 'paga',
  REFUNDED: 'estornada',
  CHARGEBACK_REQUESTED: 'estornada',
  CHARGEBACK_DISPUTE: 'estornada',
};

/** `PENDING`, análise de risco e status que ainda não conhecemos: pendente. */
export const situacaoDaCobranca = (c: CobrancaAsaas): InvoiceStatus =>
  c.deleted ? 'cancelada' : (SITUACOES[c.status] ?? 'pendente');

const emAberto = (status: InvoiceStatus) => status === 'pendente' || status === 'vencida';

/** Uma transação por vez mexe na cobrança de cada organização. */
export const travarCobranca = (tx: Transaction, orgId: string) =>
  tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`cobranca:${orgId}`}, 0))`);

export interface Retrato {
  assinatura: AssinaturaAsaas;
  cobrancas: CobrancaAsaas[];
  nota?: NotaAsaas;
}

/** Pelo id do Asaas; antes de ele ser gravado, pela referência que mandamos (o id da linha). */
async function linhaDa(tx: Transaction, { id, externalReference }: AssinaturaAsaas) {
  const porReferencia =
    externalReference && and(isNull(subscription.asaasId), eq(subscription.id, externalReference));
  const [linha] = await tx
    .select()
    .from(subscription)
    .where(or(eq(subscription.asaasId, id), porReferencia || undefined));
  return linha;
}

async function gravarFatura(
  tx: Transaction,
  linha: { id: string; orgId: string },
  cobranca: CobrancaAsaas,
  agora: Date,
) {
  const status = situacaoDaCobranca(cobranca);
  const dia = cobranca.confirmedDate ?? cobranca.clientPaymentDate ?? cobranca.paymentDate;
  const quitada = status === 'paga' || status === 'estornada';
  const pagoEm = quitada ? (dia ? new Date(`${dia}T12:00:00-03:00`) : agora) : null;
  const dados = {
    status,
    valor: cobranca.value,
    vencimento: cobranca.dueDate,
    formaPagamento: formaDe(cobranca.billingType),
    urlFatura: cobranca.invoiceUrl ?? null,
    atualizadoEm: agora,
  };
  await tx
    .insert(invoice)
    .values({
      orgId: linha.orgId,
      subscriptionId: linha.id,
      asaasId: cobranca.id,
      ...dados,
      pagoEm,
    })
    .onConflictDoUpdate({
      target: invoice.asaasId,
      // O primeiro momento do pagamento não muda em reentregas.
      set: {
        ...dados,
        pagoEm: quitada ? sql`coalesce(${invoice.pagoEm}, excluded.pago_em)` : null,
      },
    });
}

/** NFS-e autorizada vira link na fatura; cancelada, o link dela sai. */
async function gravarNota(tx: Transaction, nota: NotaAsaas) {
  if (!nota.payment) return;
  const daCobranca = eq(invoice.asaasId, nota.payment);
  if (nota.status === 'AUTHORIZED' && nota.pdfUrl) {
    await tx.update(invoice).set({ urlNfse: nota.pdfUrl }).where(daCobranca);
  } else if (nota.status === 'CANCELED') {
    const mesma = nota.pdfUrl ? eq(invoice.urlNfse, nota.pdfUrl) : undefined;
    await tx.update(invoice).set({ urlNfse: null }).where(and(daCobranca, mesma));
  }
}

/** Grava o retrato e recalcula a assinatura a partir de todas as faturas dela. */
export async function espelhar(tx: Transaction, retrato: Retrato, agora: Date) {
  const { assinatura, cobrancas, nota } = retrato;
  const linha = await linhaDa(tx, assinatura);
  if (!linha) return null;
  for (const cobranca of cobrancas) await gravarFatura(tx, linha, cobranca, agora);
  if (nota) await gravarNota(tx, nota);

  const faturas = await tx
    .select({ status: invoice.status, vencimento: invoice.vencimento })
    .from(invoice)
    .where(eq(invoice.subscriptionId, linha.id));
  const ativa = !assinatura.deleted && assinatura.status === 'ACTIVE';
  const tem = (status: InvoiceStatus) => faturas.some((f) => f.status === status);
  const status: SubscriptionStatus = !ativa
    ? 'cancelada'
    : tem('vencida')
      ? 'inadimplente'
      : tem('paga')
        ? 'ativa'
        : 'pendente';
  const dias = (filtro: (s: InvoiceStatus) => boolean) =>
    faturas.flatMap((f) => (filtro(f.status) ? [f.vencimento] : [])).sort();
  const ultimaPaga = dias((s) => s === 'paga').at(-1);

  const [atual] = await tx
    .update(subscription)
    .set({
      asaasId: assinatura.id,
      asaasClienteId: assinatura.customer,
      status,
      ciclo: assinatura.cycle === 'YEARLY' ? 'anual' : 'mensal',
      formaPagamento: formaDe(assinatura.billingType) ?? linha.formaPagamento,
      valor: assinatura.value,
      vencimento: ativa ? (dias(emAberto)[0] ?? assinatura.nextDueDate ?? null) : null,
      // Fim do período já pago (RF-82): um ciclo a partir do último vencimento quitado.
      periodoFim: ultimaPaga
        ? new Date(`${somarCiclo(ultimaPaga, assinatura.cycle)}T23:59:59-03:00`)
        : null,
      canceladoEm: ativa
        ? null
        : sql`coalesce(${subscription.canceladoEm}, ${agora.toISOString()}::timestamptz)`,
      atualizadoEm: agora,
    })
    .where(eq(subscription.id, linha.id))
    .returning();
  return atual!;
}
