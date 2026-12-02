// Cria o cliente e a assinatura no Asaas, com NFS-e automática (E15-01, RF-81). Sem APIs do
// Worker. Quem chama já conferiu sessão e papel (`gestor`); `orgId` vem da sessão.
import {
  auditLog,
  membership,
  organization,
  subscription,
  withJob,
  type Database,
  type Transaction,
} from '@imobiliary/db';
import {
  ApiException,
  type BillingCycle,
  type Checkout,
  type PaymentMethod,
} from '@imobiliary/shared/contracts';
import { dayInSaoPaulo } from '@imobiliary/shared/format';
import { and, desc, eq } from 'drizzle-orm';

import type { Asaas, ConfigNotaFiscal, Pagador } from './asaas/gateway';
import { espelhar, situacaoDaCobranca, TIPO_DA_FORMA, travarCobranca } from './espelho';
import { assentosCobrados, planoDe, valorDoCiclo } from './precos';

export interface PedidoDeAssinatura {
  formaPagamento: PaymentMethod;
  ciclo: BillingCycle;
  /** Obrigatório enquanto a organização não é cliente no Asaas. */
  pagador?: Pagador;
}

export interface DepsDeCobranca {
  asaas: Asaas;
  /** Login do papel `imobiliary_jobs`: a aplicação não grava cobrança. */
  jobs: Database;
  notaFiscal: ConfigNotaFiscal;
  agora?: Date;
}

interface Quem {
  orgId: string;
  userId: string;
}

const daOrganizacao = (tx: Transaction, orgId: string) =>
  tx
    .select()
    .from(subscription)
    .where(eq(subscription.orgId, orgId))
    .orderBy(desc(subscription.criadoEm));

/** Grava a linha local antes de falar com o Asaas: o id dela é a referência lá. */
async function preparar(tx: Transaction, { orgId }: Quem, pedido: PedidoDeAssinatura) {
  const [org] = await tx.select().from(organization).where(eq(organization.id, orgId));
  if (!org?.creciValidadoEm) throw new ApiException('creci_nao_validado');
  if (org.statusConta === 'suspensa') throw new ApiException('conta_inativa');

  const linhas = await daOrganizacao(tx, orgId);
  const vigente = linhas.find((l) => l.status !== 'cancelada');
  const { ciclo, formaPagamento } = pedido;
  if (vigente?.asaasId) {
    if (vigente.ciclo === ciclo && vigente.formaPagamento === formaPagamento) return vigente.id;
    throw new ApiException('conflito', 'Já existe uma assinatura. Troque o ciclo ou o pagamento');
  }
  if (!pedido.pagador && !linhas.some((l) => l.asaasClienteId)) {
    const campo = { campo: 'cpfCnpj', mensagem: 'Informe o CPF ou CNPJ' };
    throw new ApiException('validacao', campo.mensagem, [campo]);
  }

  const corretores = await tx
    .select({ id: membership.id })
    .from(membership)
    .where(
      and(
        eq(membership.orgId, orgId),
        eq(membership.ativo, true),
        eq(membership.papel, 'corretor'),
      ),
    );
  const plano = planoDe(org.tipo);
  const assentos = assentosCobrados(plano, corretores.length);
  const valor = valorDoCiclo(plano, assentos, ciclo);
  const dados = { plano, ciclo, formaPagamento, assentos, valor };
  if (vigente) {
    await tx.update(subscription).set(dados).where(eq(subscription.id, vigente.id));
    return vigente.id;
  }
  const [nova] = await tx
    .insert(subscription)
    .values({ orgId, ...dados })
    .returning({ id: subscription.id });
  return nova!.id;
}

/** Nunca antes do fim do teste grátis nem de um período que já está pago. */
async function primeiroVencimento(tx: Transaction, orgId: string, agora: Date) {
  const [org] = await tx
    .select({ teste: organization.testeTerminaEm })
    .from(organization)
    .where(eq(organization.id, orgId));
  const pagos = (await daOrganizacao(tx, orgId)).map((l) => l.periodoFim);
  const dias = [agora, org?.teste, ...pagos].flatMap((d) => (d ? [dayInSaoPaulo(d)] : []));
  return dias.sort().at(-1)!;
}

export async function assinar(
  quem: Quem,
  pedido: PedidoDeAssinatura,
  { asaas, jobs, notaFiscal, agora = new Date() }: DepsDeCobranca,
): Promise<Checkout> {
  const { orgId, userId } = quem;
  const noBanco = <T>(run: (tx: Transaction) => Promise<T>) =>
    withJob(jobs, { orgId }, async (tx) => {
      await travarCobranca(tx, orgId);
      return run(tx);
    });
  const linhaId = await noBanco((tx) => preparar(tx, quem, pedido));

  // As chamadas ficam sob a trava: dois cliques não criam duas assinaturas. Se algo falhar, a
  // próxima tentativa reencontra no Asaas, pela referência, o que já foi criado.
  return noBanco(async (tx) => {
    const linhas = await daOrganizacao(tx, orgId);
    const linha = linhas.find((l) => l.id === linhaId)!;
    const mudanca = {
      billingType: TIPO_DA_FORMA[pedido.formaPagamento],
      cycle: pedido.ciclo === 'anual' ? ('YEARLY' as const) : ('MONTHLY' as const),
      value: linha.valor,
    };
    let assinatura = linha.asaasId
      ? await asaas.assinatura(linha.asaasId)
      : await asaas.assinaturaPorReferencia(linha.id);

    // Já gravada e sumida no Asaas (chave de outro ambiente, por exemplo): não recria às cegas.
    if (!assinatura && linha.asaasId) throw new ApiException('servico_indisponivel');
    if (!assinatura) {
      const cliente =
        linhas.find((l) => l.asaasClienteId)?.asaasClienteId ??
        (await asaas.clientePorReferencia(orgId))?.id ??
        (await asaas.criarCliente({ ...pedido.pagador!, externalReference: orgId })).id;
      assinatura = await asaas.criarAssinatura({
        ...mudanca,
        customer: cliente,
        nextDueDate: await primeiroVencimento(tx, orgId, agora),
        description: 'Assinatura Imobiliary',
        externalReference: linha.id,
      });
      await tx.insert(auditLog).values({
        orgId,
        atorId: userId,
        acao: 'cobranca.assinar',
        alvo: linha.id,
        dados: { ciclo: pedido.ciclo, forma: pedido.formaPagamento, assentos: linha.assentos },
      });
    } else if (
      assinatura.billingType !== mudanca.billingType ||
      assinatura.cycle !== mudanca.cycle ||
      assinatura.value !== mudanca.value
    ) {
      // Sobrou de uma tentativa com outra escolha.
      assinatura = await asaas.atualizarAssinatura(assinatura.id, mudanca);
    }
    await asaas.configurarNotaFiscal(assinatura.id, notaFiscal);

    const cobrancas = await asaas.cobrancasDaAssinatura(assinatura.id);
    const atual = await espelhar(tx, { assinatura, cobrancas }, agora);
    const aberta = cobrancas
      .filter((c) => ['pendente', 'vencida'].includes(situacaoDaCobranca(c)))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
    return {
      assinatura: {
        plano: atual!.plano,
        ciclo: atual!.ciclo,
        assentos: atual!.assentos,
        status: atual!.status,
        valor: atual!.valor,
        formaPagamento: atual!.formaPagamento!,
        proximoVencimento: atual!.vencimento,
      },
      pagamentoUrl: aberta?.invoiceUrl ?? null,
      pixCopiaECola:
        aberta && pedido.formaPagamento === 'pix' ? await asaas.pixCopiaECola(aberta.id) : null,
    };
  });
}
