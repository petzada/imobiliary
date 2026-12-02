// Prova que o esquema atende o Better Auth com os plugins previstos (D11). A configuração
// de verdade (e-mails, Google, papéis) é da E09.
import { randomBytes } from 'node:crypto';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { organization, twoFactor } from 'better-auth/plugins';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  authOrganizationSchema,
  authSchema,
  authUserOptions,
  membership,
  organization as organizationTable,
  user,
} from '../src';
import { connectAs, createTestDatabase, type TestDatabase } from '../src/testing';

// Gerados na hora: não há credencial no repositório.
const password = randomBytes(18).toString('base64url');
const baseURL = 'http://localhost:3000';

let database: TestDatabase;
/** O Better Auth conecta com o papel próprio dele (E02-02). */
let login: Awaited<ReturnType<typeof connectAs>>;
beforeAll(async () => {
  database = await createTestDatabase();
  login = await connectAs(database.url, 'auth');
});
afterAll(async () => {
  await login?.close();
  await database?.drop();
});

const createAuth = () =>
  betterAuth({
    baseURL,
    secret: randomBytes(32).toString('base64url'),
    database: drizzleAdapter(login.db, { provider: 'pg', schema: authSchema }),
    user: authUserOptions,
    emailAndPassword: { enabled: true },
    rateLimit: { enabled: true, storage: 'database' },
    plugins: [organization({ schema: authOrganizationSchema }), twoFactor()],
  });

describe('Better Auth sobre o esquema', () => {
  it('cadastra, entra, cria organização, convida, liga 2FA e limita tentativas', async () => {
    const auth = createAuth();
    const signUp = await auth.api.signUpEmail({
      body: {
        name: 'Corretora Teste',
        email: 'dona@exemplo.test',
        password,
        telefone: '11900000000',
      },
      returnHeaders: true,
    });
    const headers = new Headers({
      cookie: signUp.headers
        .getSetCookie()
        .map((c) => c.split(';')[0])
        .join('; '),
    });

    const org = await auth.api.createOrganization({
      headers,
      body: { name: 'Imobiliária Teste', slug: 'imobiliaria-teste', tipo: 'imobiliaria' },
    });
    await auth.api.createInvitation({
      headers,
      body: { organizationId: org.id, email: 'nova@exemplo.test', role: 'admin' },
    });
    await auth.api.enableTwoFactor({ headers, body: { password } });

    const response = await auth.handler(
      new Request(`${baseURL}/api/auth/sign-in/email`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: baseURL,
          'x-forwarded-for': '203.0.113.7',
        },
        body: JSON.stringify({ email: 'dona@exemplo.test', password }),
      }),
    );
    expect(response.status).toBe(200);

    const { db, pool } = database;
    const [owner] = await db.select().from(user).where(eq(user.email, 'dona@exemplo.test'));
    expect(owner).toMatchObject({ telefone: '11900000000', adminPlataforma: false });
    const [saved] = await db.select().from(organizationTable);
    expect(saved).toMatchObject({ tipo: 'imobiliaria', statusConta: 'em_validacao' });
    expect(await db.select().from(membership)).toMatchObject([{ papel: 'owner', ativo: true }]);
    for (const table of ['invitation', 'two_factor', 'session', 'account', 'rate_limit']) {
      const { rows } = await pool.query(`SELECT 1 FROM ${table}`);
      expect(rows.length, table).toBeGreaterThan(0);
    }
  });

  it('não deixa o cliente aprovar a própria conta', async () => {
    const auth = createAuth();
    await expect(
      auth.api.signUpEmail({
        body: {
          name: 'Intrusa',
          email: 'intrusa@exemplo.test',
          password,
          // @ts-expect-error campo exclusivo do servidor
          adminPlataforma: true,
        },
      }),
    ).rejects.toThrow();
  });
});
