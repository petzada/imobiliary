// Domínio ativo e cobrança são da plataforma: só jobs e administração auditada os mudam.
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolveHost, withAdmin, withJob, withOrg, type Transaction } from '../src';
import * as schema from '../src/schema';
import { connectAs, createTestDatabase, type TestDatabase } from '../src/testing';
import { seedOrg, type SeededOrg } from './fixtures';

type Login = Awaited<ReturnType<typeof connectAs>>;

const { domain, subscription, invoice } = schema;

let owner: TestDatabase;
let app: Login;
let jobs: Login;
let admin: Login;
let a: SeededOrg;
let boss: string;

beforeAll(async () => {
  owner = await createTestDatabase();
  [app, jobs, admin] = await Promise.all([
    connectAs(owner.url, 'app'),
    connectAs(owner.url, 'jobs'),
    connectAs(owner.url, 'admin'),
  ]);
  a = await seedOrg(owner.db, 'a');
  // O cadastro começa sem o domínio ativo que as fixtures gravam.
  await owner.db.delete(domain);
  const [user] = await owner.db
    .insert(schema.user)
    .values({ nome: 'Plataforma', email: 'adm@exemplo.test', adminPlataforma: true })
    .returning();
  boss = user!.id;
});
afterAll(async () => {
  await Promise.all([app?.close(), jobs?.close(), admin?.close()]);
  await owner?.drop();
});

const denied = { cause: { code: '42501' } };
const asApp = <T>(run: (tx: Transaction) => Promise<T>) => withOrg(app.db, { orgId: a.orgId }, run);
const asJob = <T>(run: (tx: Transaction) => Promise<T>) =>
  withJob(jobs.db, { orgId: a.orgId }, run);
const HOST = 'vitrine.exemplo.test';
const own = eq(domain.host, HOST);
const state = async () =>
  (
    await owner.db
      .select({ host: domain.host, status: domain.statusSsl, verificadoEm: domain.verificadoEm })
      .from(domain)
  )[0];

describe('domínio próprio', () => {
  it('a aplicação cadastra pendente, mas não ativa o domínio nem por bug', async () => {
    const row = { orgId: a.orgId, host: HOST, tipo: 'proprio' as const };
    for (const forged of [
      { statusSsl: 'ativo' as const },
      { statusSsl: 'erro' as const },
      { statusSsl: 'verificando' as const },
      { verificadoEm: new Date() },
    ]) {
      await expect(
        asApp((tx) => tx.insert(domain).values({ ...row, ...forged })),
      ).rejects.toMatchObject(denied);
    }
    await asApp((tx) => tx.insert(domain).values(row));
    for (const forged of [
      { statusSsl: 'ativo' as const },
      { statusSsl: 'erro' as const },
      { verificadoEm: new Date() },
      { host: 'outro.exemplo.test' },
      { tipo: 'subdominio' as const },
    ]) {
      await expect(
        asApp((tx) => tx.update(domain).set(forged).where(own)),
        JSON.stringify(forged),
      ).rejects.toMatchObject(denied);
    }
    // "Verificar de novo" e guardar as instruções continuam com a aplicação.
    await asApp((tx) =>
      tx.update(domain).set({ statusSsl: 'verificando', cfHostnameId: 'cf-1' }).where(own),
    );
    expect(await state()).toEqual({ host: HOST, status: 'verificando', verificadoEm: null });
    expect(await resolveHost(app.db, HOST)).toBeNull();
  });

  it('os jobs ativam; a aplicação não troca o endereço do ativo e pode removê-lo', async () => {
    await asJob((tx) =>
      tx.update(domain).set({ statusSsl: 'ativo', verificadoEm: new Date() }).where(own),
    );
    expect((await resolveHost(app.db, HOST))?.orgId).toBe(a.orgId);
    await expect(
      asApp((tx) => tx.update(domain).set({ host: 'vitima.exemplo.test' }).where(own)),
    ).rejects.toMatchObject(denied);
    // Reenviar o estado como está não é mudança.
    await asApp((tx) => tx.update(domain).set({ statusSsl: 'ativo' }).where(own));
    await asApp((tx) => tx.delete(domain).where(own));
    expect(await state()).toBeUndefined();
  });

  it('a administração auditada também pode', async () => {
    await asApp((tx) => tx.insert(domain).values({ orgId: a.orgId, host: HOST, tipo: 'proprio' }));
    await withAdmin(admin.db, { adminId: boss, action: 'dominio', orgId: a.orgId }, (tx) =>
      tx.update(domain).set({ statusSsl: 'ativo' }).where(own),
    );
    expect((await state())!.status).toBe('ativo');
  });
});

describe('cobrança', () => {
  it('a aplicação lê, mas não cria nem altera assinatura ou fatura', async () => {
    const read = await asApp(async (tx) => ({
      assinaturas: await tx.select({ status: subscription.status }).from(subscription),
      faturas: await tx.select({ status: invoice.status }).from(invoice),
    }));
    expect(read).toEqual({
      assinaturas: [{ status: 'pendente' }],
      faturas: [{ status: 'pendente' }],
    });
    for (const statement of [
      `UPDATE subscription SET status = 'ativa'`,
      `UPDATE subscription SET valor = 0, assentos = 99`,
      `UPDATE invoice SET status = 'paga', pago_em = now()`,
      `DELETE FROM invoice`,
      `INSERT INTO subscription (org_id, plano, valor, status) VALUES ('${a.orgId}', 'corretor', 0, 'ativa')`,
      `INSERT INTO invoice (org_id, subscription_id, valor, vencimento, status)
       SELECT org_id, id, 0, now(), 'paga' FROM subscription`,
    ]) {
      await expect(
        asApp((tx) => tx.execute(sql.raw(statement))),
        statement,
      ).rejects.toMatchObject(denied);
    }
  });

  it('só os jobs acham a organização de uma cobrança, pelo Asaas ou pela referência', async () => {
    const [linha] = await owner.db
      .select({ id: subscription.id, orgId: subscription.orgId })
      .from(subscription)
      .where(eq(subscription.orgId, a.orgId));
    const achar = (asaasId: string, referencia: string) =>
      sql`SELECT app.org_da_cobranca(${asaasId}, ${referencia}) AS org_id`;
    const porReferencia = await withJob(jobs.db, 'global', (tx) =>
      tx.execute(achar('sub_ainda_nao_gravada', linha!.id)),
    );
    expect(porReferencia.rows).toEqual([{ org_id: a.orgId }]);
    const nenhuma = await withJob(jobs.db, 'global', (tx) => tx.execute(achar('sub_x', 'x')));
    expect(nenhuma.rows).toEqual([{ org_id: null }]);
    await expect(asApp((tx) => tx.execute(achar('sub_x', linha!.id)))).rejects.toMatchObject(
      denied,
    );
  });

  it('os jobs gravam o espelho do Asaas', async () => {
    await asJob(async (tx) => {
      await tx.update(subscription).set({ status: 'ativa' });
      await tx.update(invoice).set({ status: 'paga', pagoEm: new Date() });
    });
    const [row] = await owner.db.select({ status: invoice.status }).from(invoice);
    expect(row).toEqual({ status: 'paga' });
  });
});
