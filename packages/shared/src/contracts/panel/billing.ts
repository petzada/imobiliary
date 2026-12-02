// `billing.*` (E15). Dados de cartão ficam no Asaas: aqui só links de pagamento (D9, D12, D17).
import { z } from 'zod';

import { AccountStatus } from '../org';
import { DateOnly, HttpUrl, Id, Money, text, Timestamp } from '../primitives';
import { fnFactory, NoInput, Total } from './common';

const fn = fnFactory('E15');

export const PLAN_PRICE_BRL = { corretor: 149, imobiliaria: 109 } as const;
export const TRIAL_DAYS = 14;

export const Plan = z.enum(['corretor', 'imobiliaria']);
export type Plan = z.infer<typeof Plan>;
export const BillingCycle = z.enum(['mensal', 'anual']);
export type BillingCycle = z.infer<typeof BillingCycle>;
export const PaymentMethod = z.enum(['pix', 'boleto', 'cartao']);
export type PaymentMethod = z.infer<typeof PaymentMethod>;
export const SubscriptionStatus = z.enum(['pendente', 'ativa', 'inadimplente', 'cancelada']);
export type SubscriptionStatus = z.infer<typeof SubscriptionStatus>;
export const InvoiceStatus = z.enum(['pendente', 'paga', 'vencida', 'cancelada', 'estornada']);
export type InvoiceStatus = z.infer<typeof InvoiceStatus>;

export const Subscription = z.strictObject({
  plano: Plan,
  ciclo: BillingCycle,
  assentos: z.int().min(1),
  status: SubscriptionStatus,
  /** Valor de cada cobrança do ciclo. */
  valor: Money,
  formaPagamento: PaymentMethod,
  proximoVencimento: DateOnly.nullable(),
});
export type Subscription = z.infer<typeof Subscription>;

export const Invoice = z.strictObject({
  id: Id,
  status: InvoiceStatus,
  valor: Money,
  vencimento: DateOnly,
  pagaEm: Timestamp.nullable(),
  formaPagamento: PaymentMethod,
  /** Segunda via (RF-81). */
  pagamentoUrl: HttpUrl.nullable(),
  notaFiscalUrl: HttpUrl.nullable(),
});
export type Invoice = z.infer<typeof Invoice>;

export const BillingSummary = z.strictObject({
  statusConta: AccountStatus,
  testeTerminaEm: Timestamp.nullable(),
  assentosAtivos: Total,
  assinatura: Subscription.nullable(),
  faturas: z.array(Invoice),
  /** Preenchidos depois do cancelamento (§7.7). */
  vitrineAte: Timestamp.nullable(),
  exportacaoAte: Timestamp.nullable(),
});
export type BillingSummary = z.infer<typeof BillingSummary>;

export const Checkout = z.strictObject({
  assinatura: Subscription,
  pagamentoUrl: HttpUrl.nullable(),
  pixCopiaECola: text(1000).nullable(),
});
export type Checkout = z.infer<typeof Checkout>;

const installments = z.int().min(1).max(12);

export const billingFns = {
  summary: fn('gestor', NoInput, BillingSummary),
  subscribe: fn(
    'gestor',
    z.strictObject({ formaPagamento: PaymentMethod, ciclo: BillingCycle.default('mensal') }),
    Checkout,
  ),
  changeMethod: fn('gestor', z.strictObject({ formaPagamento: PaymentMethod }), Checkout),
  /** Anual: 2 meses grátis, à vista ou em 12 vezes no cartão (§17). */
  switchAnnual: fn('gestor', z.strictObject({ parcelas: installments.default(1) }), Checkout),
  /** Sem multa; o motivo é opcional (RF-82). */
  cancel: fn(
    'gestor',
    z.strictObject({ motivo: text(500, 0).optional() }),
    z.strictObject({ vitrineAte: Timestamp, exportacaoAte: Timestamp }),
  ),
};
