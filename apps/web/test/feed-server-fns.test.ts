// `exports.feedToken` e `exports.rotateFeedToken` no Worker, com sessão real (E09) e os logins dos
// papéis. A sonda é um app mínimo, como em org-server-fns.test.ts.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { promisify } from 'node:util';
import { feedExport, membership } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { FeedExport } from '@imobiliary/shared/contracts';
import { eq } from 'drizzle-orm';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HYPERDRIVE_VAR } from '../../../scripts/local-env.mjs';
import { contaLogada, montarAuth } from './auth-apoio';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 300_000 });
vi.spyOn(console, 'info').mockImplementation(() => undefined);

const app = join(import.meta.dirname, '..');
const probe = join(app, 'dist/probe-feed');
const segredo = randomBytes(32).toString('base64url');
const server = createTestHarness({
  root: probe,
  workers: [
    {
      configPath: 'dist/server/wrangler.json',
      vars: { AUTH_MODO: 'local', BETTER_AUTH_SECRET: segredo },
    },
  ],
});

const files = {
  'vite.config.mjs': `import { cloudflare } from '@cloudflare/vite-plugin';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react from '@vitejs/plugin-react';

export default {
  root: import.meta.dirname,
  plugins: [cloudflare({ viteEnvironment: { name: 'ssr' }, inspectorPort: false }), tanstackStart(), react()],
};
`,
  'src/start.ts': `export { startInstance } from '../../../src/start';\n`,
  'src/worker.ts': `export { default } from '../../../src/worker';\n`,
  'src/router.tsx': `import { createRouter } from '@tanstack/react-router';
import { routeTree } from './routeTree.gen';
export const getRouter = () => createRouter({ routeTree });
`,
  'src/routes/__root.tsx': `import { createRootRoute, Outlet } from '@tanstack/react-router';
export const Route = createRootRoute({ component: Outlet });
`,
  'src/acoes.ts': `import { exportsFeedToken, exportsRotateFeedToken } from '../../../src/server/exports/functions';
import { criarMinhaOrganizacao, trocarMinhaOrganizacao } from '../../../src/server/org/funcoes';

export const chamadas = {
  token: () => exportsFeedToken({ data: {} }),
  trocarToken: () => exportsRotateFeedToken({ data: {} }),
  criar: (data) => criarMinhaOrganizacao({ data }),
  trocar: (data) => trocarMinhaOrganizacao({ data }),
};
`,
  'src/routes/sonda.ts': `import { createFileRoute } from '@tanstack/react-router';
import { chamadas } from '../acoes';

export const Route = createFileRoute('/sonda')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { fn, data } = await request.json();
        try {
          return Response.json(await chamadas[fn](data));
        } catch (erro) {
          return Response.json({ erro: erro.body?.code ?? erro.name });
        }
      },
    },
  },
});
`,
  // As server functions só entram no manifesto do build se uma tela as referenciar.
  'src/routes/referencia.tsx': `import { createFileRoute } from '@tanstack/react-router';
import { chamadas } from '../acoes';

export const Route = createFileRoute('/referencia')({
  component: () => <button onClick={() => void chamadas.token()}>ver</button>,
});
`,
};

async function buildProbe() {
  rmSync(probe, { recursive: true, force: true });
  mkdirSync(join(probe, 'src/routes'), { recursive: true });
  copyFileSync(join(app, 'wrangler.jsonc'), join(probe, 'wrangler.jsonc'));
  for (const [name, source] of Object.entries(files)) writeFileSync(join(probe, name), source);
  const vite = dirname(createRequire(import.meta.url).resolve('vite/package.json'));
  await promisify(execFile)(
    process.execPath,
    [join(vite, 'bin/vite.js'), 'build', '--config', relative(app, join(probe, 'vite.config.mjs'))],
    { cwd: app, env: { ...process.env, CLOUDFLARE_ENV: 'dev', NODE_ENV: 'production' } },
  );
}

let database: TestDatabase;
let logins: Awaited<ReturnType<typeof connectAs>>[] = [];
let auth: ReturnType<typeof montarAuth>;

beforeAll(async () => {
  database = await createTestDatabase();
  logins = await Promise.all([connectAs(database.url, 'app'), connectAs(database.url, 'auth')]);
  const [loginApp, loginAuth] = logins;
  auth = montarAuth(loginAuth!.db, { segredo });
  await buildProbe();
  process.env[HYPERDRIVE_VAR] = loginApp!.url;
  process.env[`${HYPERDRIVE_VAR}_AUTH`] = loginAuth!.url;
  await server.listen();
});

afterAll(async () => {
  await server.close();
  delete process.env[HYPERDRIVE_VAR];
  delete process.env[`${HYPERDRIVE_VAR}_AUTH`];
  rmSync(probe, { recursive: true, force: true });
  await Promise.all(logins.map((login) => login.close()));
  await database?.drop();
});

type Person = Awaited<ReturnType<typeof contaLogada>> | null;

async function call(person: Person, fn: string, data?: object) {
  const response = await server.fetch('/sonda', {
    method: 'POST',
    headers: { cookie: person?.nav.headers().get('cookie') ?? '' },
    body: JSON.stringify({ fn, data }),
  });
  return (await response.json()) as Record<string, unknown>;
}

describe('exports.feedToken e exports.rotateFeedToken', () => {
  it('só o gestor, na organização da sessão', async () => {
    const owner = await contaLogada(auth, 'ana@exemplo.test', 'Ana Teste');
    const broker = await contaLogada(auth, 'bruno@exemplo.test', 'Bruno Teste');
    const created = await call(owner, 'criar', {
      tipo: 'autonomo',
      nome: 'Ana Corretora',
      creciNumero: '12345',
      creciUf: 'SP',
    });
    const orgId = String(created.orgId);
    await database.db
      .insert(membership)
      .values({ orgId, userId: broker.userId, papel: 'corretor' });
    expect(await call(broker, 'trocar', { orgId })).toEqual({ orgId });

    for (const fn of ['token', 'trocarToken']) {
      expect(await call(null, fn)).toEqual({ erro: 'nao_autenticado' });
      expect(await call(broker, fn)).toEqual({ erro: 'sem_permissao' });
    }
    const stored = () => database.db.select().from(feedExport).where(eq(feedExport.orgId, orgId));
    expect(await stored()).toEqual([]);

    const first = FeedExport.parse(await call(owner, 'token'));
    expect(first.url).toMatch(/^https?:\/\/[^/]+\/api\/v1\/feeds\/vrsync\//);
    expect(first.url.endsWith(`/${first.token}.xml`)).toBe(true);
    const next = FeedExport.parse(await call(owner, 'trocarToken'));
    expect(next.token).not.toBe(first.token);
    expect((await stored()).map((row) => row.token)).toEqual([next.token]);
  });
});
