// Banco temporário com o login do papel de jobs e o Asaas falso, para os testes de cobrança.
import {
  invoice,
  membership,
  organization,
  subscription,
  user,
  webhookEvent,
} from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import type { OrgType } from '@imobiliary/shared/contracts';
import { asc, eq } from 'drizzle-orm';

import { asaasFalso, type EventoAsaas } from '../src/server/billing/asaas/falso';
import type { Asaas, Pagador } from '../src/server/billing/asaas/gateway';
import { assinar, type PedidoDeAssinatura } from '../src/server/billing/assinar';
import {
  processarEvento,
  receberWebhookAsaas,
  type Resultado,
} from '../src/server/billing/webhook';

export const AGORA = new Date('2026-12-02T15:00:00Z');
export const FIM_DO_TESTE = new Date('2026-12-10T15:00:00Z');
export const TOKEN = 'token-ficticio-do-webhook-com-32-caracteres';
export const PAGADOR: Pagador = { name: 'Pessoa Fictícia', cpfCnpj: '00000000000' };
export const NOTA = { municipalServiceCode: '1.05', municipalServiceName: 'Teste', iss: 2 };

export async function montarCobranca() {
  const database: TestDatabase = await createTestDatabase();
  const login = await connectAs(database.url, 'jobs', { max: 6 });
  const asaas = asaasFalso({ agora: () => AGORA });
  let numero = 0;

  async function novaOrg(opcoes: { tipo?: OrgType; corretores?: number } = {}) {
    const { tipo = 'autonomo', corretores = 0 } = opcoes;
    const chave = `cob${++numero}`;
    const orgId = `org-${chave}`;
    await database.db.insert(organization).values({
      id: orgId,
      tipo,
      nome: `Organização ${chave}`,
      slug: chave,
      statusConta: 'teste',
      creciValidadoEm: AGORA,
      testeTerminaEm: FIM_DO_TESTE,
    });
    const papeis = ['owner' as const, ...Array<'corretor'>(corretores).fill('corretor')];
    const ids: string[] = [];
    for (const [i, papel] of papeis.entries()) {
      const [pessoa] = await database.db
        .insert(user)
        .values({ nome: `Pessoa ${i}`, email: `${chave}-${i}@exemplo.test` })
        .returning({ id: user.id });
      ids.push(pessoa!.id);
      await database.db.insert(membership).values({ orgId, userId: pessoa!.id, papel });
    }
    return { orgId, userId: ids[0]! };
  }

  const assinarCom = (
    quem: { orgId: string; userId: string },
    pedido: Partial<PedidoDeAssinatura> = {},
    gateway: Asaas = asaas,
  ) =>
    assinar(
      quem,
      { formaPagamento: 'pix', ciclo: 'mensal', pagador: PAGADOR, ...pedido },
      { asaas: gateway, jobs: login.db, notaFiscal: NOTA, agora: AGORA },
    );

  /** Faz o papel do Asaas: um `POST` com o token no cabeçalho. */
  async function entregar(
    evento: unknown,
    opcoes: { token?: string | null; gateway?: Asaas; esperado?: string } = {},
  ) {
    const { token = TOKEN, gateway = asaas, esperado = TOKEN } = opcoes;
    let resultado: Resultado | undefined;
    const request = new Request('http://localhost/api/webhooks/asaas', {
      method: 'POST',
      headers: token === null ? {} : { 'asaas-access-token': token },
      body: typeof evento === 'string' ? evento : JSON.stringify(evento),
    });
    const resposta = await receberWebhookAsaas(request, {
      token: esperado,
      aplicar: async (e) =>
        (resultado = await processarEvento(e, { asaas: gateway, jobs: login.db, agora: AGORA })),
    });
    return { status: resposta.status, resultado };
  }

  async function entregarTodos(eventos: EventoAsaas[]) {
    for (const evento of eventos) {
      const { status } = await entregar(evento);
      if (status !== 200) throw new Error(`${evento.event} respondeu ${status}`);
    }
  }

  const assinaturas = (orgId: string) =>
    database.db.select().from(subscription).where(eq(subscription.orgId, orgId));
  const faturas = (orgId: string) =>
    database.db
      .select()
      .from(invoice)
      .where(eq(invoice.orgId, orgId))
      .orderBy(asc(invoice.vencimento));
  const recebidos = () => database.db.select().from(webhookEvent);

  return {
    database,
    asaas,
    jobs: login.db,
    novaOrg,
    assinar: assinarCom,
    entregar,
    entregarTodos,
    assinaturas,
    faturas,
    recebidos,
    async encerrar() {
      await login.close();
      await database.drop();
    },
  };
}

export type Cobranca = Awaited<ReturnType<typeof montarCobranca>>;
