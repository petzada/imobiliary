// O Asaas (D12) atrás de uma interface: o produto não conhece URL, chave nem formato de envio.
// Nomes de campos e valores são os da API v3. Não existe campo de cartão em lugar nenhum: o
// cartão é digitado na fatura hospedada pelo Asaas (`invoiceUrl`) e fica só lá (D9, D12).
import { z } from 'zod';

export const TipoDeCobranca = z.enum(['PIX', 'BOLETO', 'CREDIT_CARD', 'UNDEFINED']);
export type TipoDeCobranca = z.infer<typeof TipoDeCobranca>;
export type CicloAsaas = 'MONTHLY' | 'YEARLY';

const texto = z.string().nullish();

// Respostas de terceiros toleram campos extras; valores novos de status não podem quebrar nada.
export const ClienteAsaas = z.looseObject({ id: z.string(), externalReference: texto });
export type ClienteAsaas = z.infer<typeof ClienteAsaas>;

export const AssinaturaAsaas = z.looseObject({
  id: z.string(),
  customer: z.string(),
  billingType: z.string(),
  cycle: z.string(),
  value: z.number(),
  nextDueDate: texto,
  status: z.string(),
  deleted: z.boolean().optional(),
  externalReference: texto,
});
export type AssinaturaAsaas = z.infer<typeof AssinaturaAsaas>;

export const CobrancaAsaas = z.looseObject({
  id: z.string(),
  subscription: texto,
  billingType: z.string(),
  status: z.string(),
  value: z.number(),
  dueDate: z.string(),
  paymentDate: texto,
  confirmedDate: texto,
  clientPaymentDate: texto,
  invoiceUrl: texto,
  deleted: z.boolean().optional(),
});
export type CobrancaAsaas = z.infer<typeof CobrancaAsaas>;

/** NFS-e de uma cobrança. */
export const NotaAsaas = z.looseObject({
  id: z.string(),
  payment: texto,
  status: z.string(),
  pdfUrl: texto,
});
export type NotaAsaas = z.infer<typeof NotaAsaas>;

/** Quem paga. O CPF ou CNPJ vai ao Asaas e não é gravado no nosso banco nem em log. */
export interface Pagador {
  name: string;
  cpfCnpj: string;
  email?: string;
}

export interface NovaAssinatura {
  customer: string;
  billingType: TipoDeCobranca;
  cycle: CicloAsaas;
  value: number;
  /** Vencimento da primeira cobrança (`AAAA-MM-DD`). */
  nextDueDate: string;
  description: string;
  externalReference: string;
}

export type MudancaDeAssinatura = Partial<
  Pick<NovaAssinatura, 'billingType' | 'cycle' | 'value' | 'nextDueDate'>
>;

/** Dados fiscais da empresa que emite (a plataforma). A nota sai na confirmação do pagamento. */
export interface ConfigNotaFiscal {
  municipalServiceCode: string;
  municipalServiceName: string;
  /** Alíquota do ISS, em %. */
  iss: number;
}

export interface Asaas {
  clientePorReferencia(referencia: string): Promise<ClienteAsaas | null>;
  criarCliente(dados: Pagador & { externalReference: string }): Promise<ClienteAsaas>;
  assinaturaPorReferencia(referencia: string): Promise<AssinaturaAsaas | null>;
  criarAssinatura(dados: NovaAssinatura): Promise<AssinaturaAsaas>;
  /** Muda também as cobranças ainda em aberto. */
  atualizarAssinatura(id: string, mudanca: MudancaDeAssinatura): Promise<AssinaturaAsaas>;
  /** Encerra a recorrência e apaga as cobranças em aberto; as pagas ficam. */
  removerAssinatura(id: string): Promise<void>;
  /** Liga a NFS-e automática; repetir não duplica. */
  configurarNotaFiscal(assinaturaId: string, config: ConfigNotaFiscal): Promise<void>;
  assinatura(id: string): Promise<AssinaturaAsaas | null>;
  cobrancasDaAssinatura(id: string): Promise<CobrancaAsaas[]>;
  cobranca(id: string): Promise<CobrancaAsaas | null>;
  pixCopiaECola(cobrancaId: string): Promise<string | null>;
  nota(id: string): Promise<NotaAsaas | null>;
}

/** Sem corpo nem URL: a resposta do Asaas pode trazer dados pessoais. */
export class ErroAsaas extends Error {
  constructor(readonly status: number) {
    super(`Asaas respondeu ${status}`);
    this.name = 'ErroAsaas';
  }
}

/** Mesmo dia do mês seguinte (ou do ano), ou o último quando o mês é mais curto. */
export function somarCiclo(dia: string, ciclo: string): string {
  const [ano, mes, d] = dia.split('-').map(Number) as [number, number, number];
  const meses = ciclo === 'YEARLY' ? 12 : 1;
  const ultimo = new Date(Date.UTC(ano, mes + meses, 0)).getUTCDate();
  return new Date(Date.UTC(ano, mes - 1 + meses, Math.min(d, ultimo))).toISOString().slice(0, 10);
}

/** Ids vindos de fora só viram caminho de URL se tiverem a cara de um id do Asaas. */
export const ID_ASAAS = /^[A-Za-z0-9_-]{1,80}$/;
