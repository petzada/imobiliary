// Acesso público por host, administração auditada, suporte com consentimento e criação dos papéis.
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseEnv } from 'node:util';
import { eq, sql } from 'drizzle-orm';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  organization,
  resolveHost,
  withAdmin,
  withOrg,
  withPublicHost,
  withSupport,
  type Transaction,
} from '../src';
import { provisionLogins } from '../src/logins';
import { readMigrations } from '../src/migrator';
import * as schema from '../src/schema';
import { connectAs, createTestDatabase, type TestDatabase } from '../src/testing';
import { seedOrg, type SeededOrg } from './fixtures';

type Login = Awaited<ReturnType<typeof connectAs>>;

let owner: TestDatabase;
let app: Login;
let admin: Login;
let auth: Login;
let a: SeededOrg;
let b: SeededOrg;
let boss: string;

beforeAll(async () => {
  owner = await createTestDatabase();
  [app, admin, auth] = await Promise.all([
    connectAs(owner.url, 'app'),
    connectAs(owner.url, 'admin'),
    connectAs(owner.url, 'auth'),
  ]);
  a = await seedOrg(owner.db, 'a');
  b = await seedOrg(owner.db, 'b');
  const [user] = await owner.db
    .insert(schema.user)
    .values({ nome: 'Plataforma', email: 'adm@exemplo.test', adminPlataforma: true })
    .returning();
  boss = user!.id;
});
afterAll(async () => {
  await Promise.all([app?.close(), admin?.close(), auth?.close()]);
  await owner?.drop();
});

const denied = { cause: { code: '42501' } };
const total = async (tx: Transaction, table: string) =>
  (await tx.execute<{ n: number }>(sql.raw(`SELECT count(*)::int AS n FROM ${table}`))).rows[0]!.n;

describe('acesso público por host', () => {
  it('resolve subdomínio e domínio próprio ativo, e nada além disso', async () => {
    const orgOf = async (host: string) => (await resolveHost(app.db, host))?.orgId ?? null;
    const moveDomain = (org: SeededOrg, values: Partial<typeof schema.domain.$inferInsert>) =>
      owner.db.update(schema.domain).set(values).where(eq(schema.domain.orgId, org.orgId));
    expect(await orgOf('b.exemplo.test')).toBe(b.orgId);
    await moveDomain(a, { statusSsl: 'verificando' });
    expect(await orgOf('a.exemplo.test')).toBeNull();
    // B tenta tomar o subdomínio de A com um domínio "próprio" ativo.
    await moveDomain(b, { host: 'org-a.imobiliary.com.br' });
    expect(await resolveHost(app.db, 'org-a.imobiliary.com.br')).toEqual({
      orgId: a.orgId,
      slug: 'org-a',
      statusConta: 'ativa',
      creciValidado: true,
    });
    expect(await orgOf('ORG-A.Imobiliary.com.br.:443')).toBe(a.orgId);
    for (const host of [
      'imobiliary.com.br',
      'x.org-a.imobiliary.com.br',
      'org-a.exemplo.test',
      'org-%.imobiliary.com.br',
      '',
    ]) {
      expect(await orgOf(host), host).toBeNull();
    }
    expect(
      (await resolveHost(app.db, 'org-b.imobiliary.localhost:3000', 'imobiliary.localhost'))?.orgId,
    ).toBe(b.orgId);
  });

  it('lê só o que é público, só daquela organização, sem escrever', async () => {
    const seen = await withPublicHost(app.db, 'org-a.imobiliary.com.br', async (tx, org) => ({
      role: (await tx.execute<{ u: string }>(sql`SELECT current_user AS u`)).rows[0]!.u,
      orgs: await tx.select({ id: organization.id }).from(organization),
      brokers: await tx.select({ id: schema.user.id, nome: schema.user.nome }).from(schema.user),
      org: org.orgId,
    }));
    expect(seen).toEqual({
      role: 'imobiliary_public',
      orgs: [{ id: a.orgId }],
      brokers: [{ id: a.userId, nome: 'Pessoa a' }],
      org: a.orgId,
    });
    const asPublic = (text: string) =>
      withPublicHost(app.db, 'org-a.imobiliary.com.br', (tx) => tx.execute(sql.raw(text)));
    for (const text of [
      'SELECT * FROM listing',
      'SELECT geom FROM listing',
      'SELECT * FROM lead',
      'SELECT * FROM location_unlock',
      'SELECT * FROM listing_nearby',
      'SELECT telefone FROM "user"',
      'SELECT import_feed_url FROM organization',
    ]) {
      await expect(asPublic(text), text).rejects.toMatchObject(denied);
    }
    const write = asPublic("UPDATE organization SET nome = 'x'").then(
      () => 'gravou',
      (error: { cause: { code: string } }) => error.cause.code,
    );
    expect(['25006', '42501']).toContain(await write);
    expect(
      await withPublicHost(app.db, 'nao-existe.imobiliary.com.br', () => Promise.resolve(1)),
    ).toBeNull();
    // O papel público não fica na conexão devolvida ao pool.
    const { rows } = await app.pool.query('SELECT current_user AS u');
    expect(rows).toEqual([{ u: app.role }]);
  });
});

describe('administração auditada', () => {
  const trail = () =>
    owner.db
      .select({
        acao: schema.auditLog.acao,
        ator: schema.auditLog.atorId,
        org: schema.auditLog.orgId,
      })
      .from(schema.auditLog)
      .where(eq(schema.auditLog.atorId, boss));

  it('sem registro não vê nada, e não há como forjar o registro', async () => {
    for (const table of ['organization', 'listing', 'lead', '"user"', 'audit_log']) {
      const { rows } = await admin.pool.query(`SELECT count(*)::int AS n FROM ${table}`);
      expect(rows, table).toEqual([{ n: 0 }]);
    }
    await expect(
      admin.pool.query(`INSERT INTO audit_log (acao) VALUES ('admin.falso')`),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      withAdmin(admin.db, { adminId: a.userId, action: 'creci.fila' }, () => Promise.resolve(1)),
    ).rejects.toMatchObject(denied);
  });

  it('grava a auditoria e abre a plataforma, sem os dados pessoais dos clientes', async () => {
    const seen = await withAdmin(
      admin.db,
      { adminId: boss, action: 'orgs.listar' },
      async (tx) => ({
        orgs: await total(tx, 'organization'),
        leads: await total(tx, 'lead'),
        visitas: await total(tx, 'visit'),
        desbloqueios: await total(tx, 'location_unlock'),
      }),
    );
    expect(seen).toEqual({ orgs: 2, leads: 0, visitas: 0, desbloqueios: 0 });
    expect(await trail()).toEqual([{ acao: 'admin.orgs.listar', ator: boss, org: null }]);

    // O registro de uma transação não vale na seguinte.
    const [log] = await owner.db
      .select({ id: schema.auditLog.id })
      .from(schema.auditLog)
      .where(eq(schema.auditLog.atorId, boss));
    const reused = await admin.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT set_config('app.auditoria', ${log!.id}, true)`);
      return total(tx, 'organization');
    });
    expect(reused).toBe(0);
  });

  it('suporte exige consentimento vigente, lê só aquela organização e não escreve', async () => {
    const support = () =>
      withSupport(admin.db, { adminId: boss, orgId: a.orgId, reason: 'chamado 1' }, async (tx) => ({
        leads: (await tx.select({ org: schema.lead.orgId }).from(schema.lead)).map((r) => r.org),
        orgs: await total(tx, 'organization'),
        alterados: (await tx.execute(sql`UPDATE listing SET status = 'pausado'`)).rowCount,
      }));
    await expect(support()).rejects.toMatchObject(denied);
    const [grant] = await owner.db
      .insert(schema.supportGrant)
      .values({ orgId: a.orgId, concedidoPor: a.userId, expiraEm: new Date(Date.now() + 60_000) })
      .returning();
    expect(await support()).toEqual({ leads: [a.orgId], orgs: 1, alterados: 0 });
    expect(await trail()).toContainEqual({ acao: 'suporte.acesso', ator: boss, org: a.orgId });
    await owner.db
      .update(schema.supportGrant)
      .set({ revogadoEm: new Date() })
      .where(eq(schema.supportGrant.id, grant!.id));
    await expect(support()).rejects.toMatchObject(denied);
  });

  it('nem a aplicação nem o Better Auth criam administrador da plataforma', async () => {
    for (const statement of [
      `UPDATE "user" SET admin_plataforma = true WHERE id = '${b.userId}'`,
      `INSERT INTO "user" (nome, email, admin_plataforma) VALUES ('x', 'x@exemplo.test', true)`,
    ]) {
      await expect(auth.pool.query(statement)).rejects.toMatchObject({ code: '42501' });
    }
    await expect(auth.pool.query('SELECT * FROM lead')).rejects.toMatchObject({ code: '42501' });
  });

  it('validação do CRECI, estado da conta e plano ficam com a plataforma', async () => {
    await owner.pool.query(
      `UPDATE organization SET status_conta = 'suspensa' WHERE id = '${a.orgId}'`,
    );
    const forged = [
      `creci_validado_em = now()`,
      `status_conta = 'ativa'`,
      `plano_id = 'pro'`,
      `teste_termina_em = now() + interval '10 years'`,
      `beta = true`,
    ];
    for (const set of forged) {
      const update = `UPDATE organization SET ${set} WHERE id = '${a.orgId}'`;
      await expect(
        withOrg(app.db, { orgId: a.orgId, userId: a.userId }, (tx) => tx.execute(sql.raw(update))),
      ).rejects.toMatchObject(denied);
      await expect(auth.pool.query(update)).rejects.toMatchObject({ code: '42501' });
    }
    await expect(
      auth.pool.query(
        `INSERT INTO organization (nome, slug, creci_validado_em, status_conta)
         VALUES ('x', 'x-validada', now(), 'ativa')`,
      ),
    ).rejects.toMatchObject({ code: '42501' });
    // O que é da organização continua editável, e o CRECI corrigido volta para a fila.
    const own = `UPDATE organization SET nome_vitrine = 'Nova', creci_validado_em = NULL WHERE id = '${a.orgId}'`;
    await withOrg(app.db, { orgId: a.orgId, userId: a.userId }, (tx) => tx.execute(sql.raw(own)));
    const created = await auth.pool.query(
      `INSERT INTO organization (nome, slug) VALUES ('x', 'x-em-validacao') RETURNING status_conta`,
    );
    expect(created.rows).toEqual([{ status_conta: 'em_validacao' }]);
    // A plataforma segue podendo validar.
    await owner.pool.query(
      `UPDATE organization SET creci_validado_em = now(), status_conta = 'ativa' WHERE id = '${a.orgId}'`,
    );
  });
});

describe('pnpm db:logins', () => {
  it('grava no .dev.vars uma string que conecta e só troca senha quando pedem', async () => {
    const root = mkdtempSync(join(tmpdir(), 'imobiliary-logins-'));
    const prefix = `imobiliary_test_prov_${randomBytes(4).toString('hex')}_`;
    const file = join(root, '.dev.vars');
    const options = { root, prefix };
    try {
      writeFileSync(file, '# local\nOUTRA=1\n');
      expect(await provisionLogins(owner.url, options)).toHaveLength(4);
      expect(await provisionLogins(owner.url, options)).toEqual([]);
      const vars = parseEnv(readFileSync(file, 'utf8'));
      expect(vars.OUTRA).toBe('1');
      const client = new Client({ connectionString: vars.DATABASE_APP_URL });
      await client.connect();
      const { rows } = await client.query('SELECT current_user AS u');
      await client.end();
      expect(rows).toEqual([{ u: `${prefix}app` }]);
      writeFileSync(file, '');
      await expect(provisionLogins(owner.url, options)).rejects.toThrow(/--rotate/);
      expect(await provisionLogins(owner.url, { ...options, rotate: true })).toHaveLength(4);
    } finally {
      for (const kind of ['app', 'auth', 'jobs', 'admin']) {
        await owner.pool.query(`DROP ROLE IF EXISTS ${prefix}${kind}`);
      }
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('papéis do servidor', () => {
  it('a criação aguenta dois bancos migrando ao mesmo tempo', async () => {
    const prefix = `imobiliary_test_papel_${randomBytes(4).toString('hex')}_`;
    const block = readMigrations()
      .find((m) => m.tag === '0002_rls')!
      .up.split('--> statement-breakpoint')[0]!
      .replaceAll('imobiliary_', prefix);
    const clients = [owner.url, owner.url].map((url) => new Client({ connectionString: url }));
    const [first, second] = clients as [Client, Client];
    try {
      await Promise.all(clients.map((c) => c.connect()));
      await first.query('BEGIN');
      await first.query(block);
      await second.query('BEGIN');
      // Fica preso no índice de papéis até o primeiro confirmar, e então segue sem erro.
      const waiting = second.query(block);
      await delay(1000);
      await first.query('COMMIT');
      await waiting;
      await second.query('COMMIT');
      const { rows } = await first.query('SELECT 1 FROM pg_roles WHERE starts_with(rolname, $1)', [
        prefix,
      ]);
      expect(rows).toHaveLength(5);
    } finally {
      for (const name of ['app', 'public', 'auth', 'jobs', 'admin']) {
        await owner.pool.query(`DROP ROLE IF EXISTS ${prefix}${name}`);
      }
      await Promise.all(clients.map((c) => c.end().catch(() => undefined)));
    }
  });
});
