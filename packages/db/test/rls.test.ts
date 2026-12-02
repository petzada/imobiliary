// Isolamento entre organizações (E02-02, RNF-21). Cada papel conecta com um login de verdade:
// o dono do banco ignora o RLS e só serve para semear e conferir.
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createDatabase,
  listJobOrganizations,
  organization,
  withJob,
  withOrg,
  withUser,
  type Database,
  type Transaction,
} from '../src';
import * as schema from '../src/schema';
import { connectAs, createTestDatabase, testDatabaseUrl, type TestDatabase } from '../src/testing';
import { ORG_TABLES, seedOrg, type SeededOrg } from './fixtures';

type Login = Awaited<ReturnType<typeof connectAs>>;

let owner: TestDatabase;
let app: Login;
let jobs: Login;
let a: SeededOrg;
let b: SeededOrg;

beforeAll(async () => {
  owner = await createTestDatabase();
  [app, jobs] = await Promise.all([connectAs(owner.url, 'app'), connectAs(owner.url, 'jobs')]);
  a = await seedOrg(owner.db, 'a');
  b = await seedOrg(owner.db, 'b');
});
afterAll(async () => {
  await Promise.all([app?.close(), jobs?.close()]);
  await owner?.drop();
});

/** Linhas afetadas, ou `'negado'` quando o banco recusa (falta de privilégio ou RLS). */
async function attempt(run: Promise<number>): Promise<number | 'negado'> {
  try {
    return await run;
  } catch (error) {
    const { code } = ((error as Error).cause ?? error) as { code?: string };
    if (code === '42501') return 'negado';
    throw error;
  }
}

const exec = async (tx: Transaction, text: string) => (await tx.execute(sql.raw(text))).rowCount!;
const count = async (tx: Transaction, from: string) =>
  (await tx.execute<{ n: number }>(sql.raw(`SELECT count(*)::int AS n FROM ${from}`))).rows[0]!.n;

/** Retrato de tudo o que é da organização B, lido pelo dono. */
async function snapshot() {
  const parts = [...ORG_TABLES.map((t) => [t, 'org_id']), ['organization', 'id']].map(
    ([table, column]) =>
      `SELECT '${table}' AS t, to_jsonb(x)::text AS linha FROM "${table}" x WHERE ${column} = '${b.orgId}'`,
  );
  const { rows } = await owner.pool.query<{ t: string; linha: string }>(
    `${parts.join(' UNION ALL ')} ORDER BY 1, 2`,
  );
  return rows;
}

/** Copia uma linha da própria organização trocando o `org_id` pelo da outra. */
async function forgeInsert(table: string, from: SeededOrg, into: string) {
  const { rows } = await owner.pool.query<{ c: string }>(
    `SELECT column_name AS c FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1 AND is_generated = 'NEVER'`,
    [table],
  );
  const columns = rows.map((r) => `"${r.c}"`);
  const values = rows.map((r) =>
    r.c === 'org_id' ? `'${into}'` : r.c === 'id' ? 'gen_random_uuid()::text' : `"${r.c}"`,
  );
  return `INSERT INTO "${table}" (${columns.join()}) SELECT ${values.join()} FROM "${table}" WHERE org_id = '${from.orgId}' LIMIT 1`;
}

describe('catálogo', () => {
  it('toda tabela com org_id está na suíte e tem RLS ligado', async () => {
    const { rows } = await owner.pool.query<{ t: string; rls: boolean }>(
      `SELECT c.relname AS t, c.relrowsecurity AS rls FROM pg_class c
       JOIN pg_attribute att ON att.attrelid = c.oid AND att.attname = 'org_id' AND NOT att.attisdropped
       WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' ORDER BY 1`,
    );
    expect(rows.map((r) => r.t)).toEqual([...ORG_TABLES]);
    expect(rows.filter((r) => !r.rls)).toEqual([]);
  });

  it('nenhum papel ignora o RLS, é dono de tabela ou herda poderes do Neon', async () => {
    const { rows } = await owner.pool.query<{ ruim: string }>(
      `SELECT rolname AS ruim FROM pg_roles r WHERE rolname LIKE 'imobiliary\\_%' AND (
         rolsuper OR rolbypassrls OR rolcreaterole
         OR EXISTS (SELECT 1 FROM pg_class WHERE relowner = r.oid AND relkind IN ('r', 'p'))
         OR EXISTS (SELECT 1 FROM pg_roles g WHERE g.rolname IN ('pg_read_all_data', 'pg_write_all_data')
                    AND pg_has_role(r.oid, g.oid, 'MEMBER')))`,
    );
    expect(rows).toEqual([]);
    const me = await app.pool.query<{ u: string }>('SELECT current_user AS u');
    expect(me.rows[0]!.u).toBe(app.role);
  });

  // Vale no Neon e no local: um dono superusuário esconderia falta de privilégio e de posse.
  it('o dono do banco de teste não é superusuário', async () => {
    const { rows } = await owner.pool.query<{ su: boolean }>(
      'SELECT rolsuper AS su FROM pg_roles WHERE rolname = current_user',
    );
    expect(rows).toEqual([{ su: false }]);
  });

  it('o dono ignora o RLS e por isso é recusado como conexão da aplicação', async () => {
    await expect(withOrg(owner.db, { orgId: a.orgId }, () => Promise.resolve(1))).rejects.toThrow(
      /ignora o RLS/,
    );
    await expect(withOrg(jobs.db, { orgId: a.orgId }, () => Promise.resolve(1))).rejects.toThrow(
      /imobiliary_app/,
    );
  });
});

describe.each([
  [
    'aplicação',
    () =>
      <T>(run: (tx: Transaction) => Promise<T>) =>
        withOrg(app.db, { orgId: a.orgId }, run),
  ],
  [
    'jobs',
    () =>
      <T>(run: (tx: Transaction) => Promise<T>) =>
        withJob(jobs.db, { orgId: a.orgId }, run),
  ],
])('%s no escopo da organização A', (_name, scope) => {
  it.each(ORG_TABLES)(
    '%s: não lê, não altera, não apaga e não grava na organização B',
    async (t) => {
      const asA = scope();
      const before = await snapshot();
      const mine = await asA((tx) => count(tx, `"${t}" WHERE org_id = '${a.orgId}'`));
      expect(mine, 'controle: a própria linha é visível').toBeGreaterThan(0);
      expect(
        await asA((tx) => count(tx, `"${t}" WHERE org_id IS DISTINCT FROM '${a.orgId}'`)),
      ).toBe(0);

      for (const statement of [
        `UPDATE "${t}" SET org_id = org_id WHERE org_id = '${b.orgId}'`,
        `DELETE FROM "${t}" WHERE org_id = '${b.orgId}'`,
      ]) {
        expect([0, 'negado']).toContain(await attempt(asA((tx) => exec(tx, statement))));
      }
      for (const statement of [
        await forgeInsert(t, a, b.orgId),
        `UPDATE "${t}" SET org_id = '${b.orgId}' WHERE org_id = '${a.orgId}'`,
      ]) {
        expect(await attempt(asA((tx) => exec(tx, statement)))).toBe('negado');
      }
      expect(await snapshot()).toEqual(before);
    },
  );

  it('organization: só a própria', async () => {
    const asA = scope();
    expect(await asA((tx) => tx.select({ id: organization.id }).from(organization))).toEqual([
      { id: a.orgId },
    ]);
    const rename = `UPDATE organization SET nome = 'invadida' WHERE id = '${b.orgId}'`;
    expect(await asA((tx) => exec(tx, rename))).toBe(0);
    for (const statement of [
      `DELETE FROM organization WHERE id = '${b.orgId}'`,
      `INSERT INTO organization (nome, slug) VALUES ('x', 'x-nova')`,
    ]) {
      expect(await attempt(asA((tx) => exec(tx, statement)))).toBe('negado');
    }
  });

  it('user: só quem é da organização, sem acesso a sessões e senhas', async () => {
    const asA = scope();
    expect(await asA((tx) => tx.select({ id: schema.user.id }).from(schema.user))).toEqual([
      { id: a.userId },
    ]);
    for (const table of ['session', 'account', 'verification', 'two_factor']) {
      expect(await attempt(asA((tx) => count(tx, table)))).toBe('negado');
    }
  });
});

describe('sem contexto', () => {
  it('não enxerga linha nenhuma', async () => {
    for (const login of [app, jobs]) {
      for (const table of [...ORG_TABLES, 'organization', '"user"']) {
        const { rows } = await login.pool.query(`SELECT count(*)::int AS n FROM ${table}`);
        expect(rows, table).toEqual([{ n: 0 }]);
      }
    }
  });
});

describe('contexto da pessoa e linhas da plataforma', () => {
  it('perfil e aparelhos são só os próprios; admin_plataforma fica fora do alcance', async () => {
    const mine = await withUser(app.db, a.userId, async (tx) => ({
      users: await tx.select({ id: schema.user.id }).from(schema.user),
      devices: await tx
        .select({ userId: schema.pushSubscription.userId })
        .from(schema.pushSubscription),
    }));
    expect(mine).toEqual({ users: [{ id: a.userId }], devices: [{ userId: a.userId }] });
    const asA = (text: string) =>
      attempt(withOrg(app.db, { orgId: a.orgId, userId: a.userId }, (tx) => exec(tx, text)));
    expect(await asA(`UPDATE "user" SET nome = 'x' WHERE id = '${b.userId}'`)).toBe(0);
    expect(await asA(`UPDATE "user" SET admin_plataforma = true`)).toBe('negado');
    expect(
      await asA(`INSERT INTO membership (org_id, user_id) VALUES ('${a.orgId}', '${b.userId}')`),
    ).toBe('negado');
    expect(
      await asA(`INSERT INTO audit_log (org_id, acao) VALUES ('${a.orgId}', 'admin.falso')`),
    ).toBe('negado');
    expect(await asA(`INSERT INTO audit_log (acao) VALUES ('sem.org')`)).toBe('negado');
  });

  it('jobs globais veem só o que não tem organização e listam as organizações', async () => {
    await owner.db.insert(schema.privacyRequest).values({ contatoHash: 'geral', tipo: 'acesso' });
    const seen = await withJob(jobs.db, 'global', async (tx) => ({
      pedidos: await tx
        .select({ hash: schema.privacyRequest.contatoHash })
        .from(schema.privacyRequest),
      imoveis: await count(tx, 'listing'),
    }));
    expect(seen).toEqual({ pedidos: [{ hash: 'geral' }], imoveis: 0 });
    expect(await withOrg(app.db, { orgId: a.orgId }, (tx) => count(tx, 'privacy_request'))).toBe(1);
    const listed = await listJobOrganizations(jobs.db);
    expect(listed.map((o) => o.orgId).sort()).toEqual([a.orgId, b.orgId].sort());
  });
});

describe('pool em modo transação (o que o Hyperdrive faz)', () => {
  // Texto de consulta idêntico para as duas organizações, sem filtro: um cache ou um contexto
  // que sobrasse na conexão apareceria aqui.
  const query = sql`SELECT org_id, pg_backend_pid() AS pid FROM listing`;
  const read = async (db: Database, orgId: string) =>
    (await withOrg(db, { orgId }, (tx) => tx.execute<{ org_id: string; pid: number }>(query))).rows;

  it('a mesma consulta, para duas organizações seguidas, na mesma conexão do servidor', async () => {
    const pooled = await connectAs(owner.url, 'app', { pooled: true, max: 1 });
    try {
      // No Neon, a `DATABASE_URL` é o pooler (PgBouncer em modo transação). O banco local não
      // tem pooler: a prova com ele é a do `pnpm db:test:neon` (ADR 0004).
      if ((await testDatabaseUrl()).includes('.neon.tech'))
        expect(pooled.url).toContain('-pooler.');
      const backends = { [a.orgId]: new Set<number>(), [b.orgId]: new Set<number>() };
      for (let i = 0; i < 10; i++) {
        for (const org of [a, b]) {
          const rows = await read(pooled.db, org.orgId);
          expect(rows.map((r) => r.org_id)).toEqual([org.orgId]);
          backends[org.orgId]!.add(rows[0]!.pid);
        }
      }
      const shared = [...backends[a.orgId]!].filter((pid) => backends[b.orgId]!.has(pid));
      expect(shared.length, 'a conexão do servidor foi reaproveitada').toBeGreaterThan(0);
      for (let i = 0; i < 5; i++) {
        const { rows } = await pooled.pool.query<{ org: string | null; n: number }>(
          `SELECT current_setting('app.org_id', true) AS org, (SELECT count(*)::int FROM listing) AS n`,
        );
        expect(rows[0]!.n).toBe(0);
        expect(rows[0]!.org || '').toBe('');
      }
    } finally {
      await pooled.close();
    }
  });

  it('não mistura organizações sob concorrência', async () => {
    const pooled = await connectAs(owner.url, 'app', { pooled: true, max: 3 });
    try {
      const orgs = Array.from({ length: 24 }, (_, i) => (i % 2 ? a : b));
      const results = await Promise.all(orgs.map((org) => read(pooled.db, org.orgId)));
      expect(results.map((rows) => rows.map((r) => r.org_id))).toEqual(orgs.map((o) => [o.orgId]));
    } finally {
      await pooled.close();
    }
  });

  it('recusa duas transações simultâneas numa conexão única, e contexto dentro de transação', async () => {
    const client = await app.pool.connect();
    try {
      const single = createDatabase(client);
      const first = withOrg(single, { orgId: a.orgId }, (tx) => count(tx, 'listing'));
      await expect(withOrg(single, { orgId: b.orgId }, () => Promise.resolve(1))).rejects.toThrow(
        /use um Pool/,
      );
      expect(await first).toBe(1);
      await expect(
        withOrg(app.db, { orgId: a.orgId }, (tx) =>
          withOrg(tx, { orgId: b.orgId }, () => Promise.resolve(1)),
        ),
      ).rejects.toThrow(/não numa transação/);
      expect(
        await withOrg(single, { orgId: b.orgId }, (tx) =>
          tx.select({ id: organization.id }).from(organization).where(eq(organization.id, b.orgId)),
        ),
      ).toHaveLength(1);
    } finally {
      client.release();
    }
  });
});
