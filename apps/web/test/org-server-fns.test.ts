// Isolamento entre duas organizações passando pelas server functions, no Worker, com os logins
// dos papéis. Uma sonda (app mínimo, como em server-fns.test.ts) chama as funções reais com o
// cookie de quem está logado; o app construído confere as telas com a mesma sessão.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { promisify } from 'node:util';

import { listing, membership, user } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { eq } from 'drizzle-orm';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { HYPERDRIVE_VAR } from '../../../scripts/local-env.mjs';
import { contaLogada, montarAuth } from './auth-apoio';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 300_000 });
vi.spyOn(console, 'info').mockImplementation(() => undefined);

const app = join(import.meta.dirname, '..');
const probe = join(app, 'dist/probe-org');
const segredo = randomBytes(32).toString('base64url');
const vars = { AUTH_MODO: 'local', BETTER_AUTH_SECRET: segredo };
const sonda = createTestHarness({
  root: probe,
  workers: [{ configPath: 'dist/server/wrangler.json', vars }],
});
const construido = createTestHarness({
  root: app,
  workers: [{ configPath: 'dist/server/wrangler.json', vars }],
});

const acoes = `import { listing } from '@imobiliary/db';
import { createServerFn } from '@tanstack/react-start';
import { exigirMembro } from '../../../src/server/org/acesso';
import { criarMinhaOrganizacao, trocarMinhaOrganizacao } from '../../../src/server/org/funcoes';
import { orgGet } from '../../../src/server/org/functions';
import { comAmbiente } from '../../../src/server/org/servidor';

// Como um domínio vizinho usaria o padrão: consulta sem filtro de organização.
const imoveis = createServerFn({ method: 'POST' }).handler(() =>
  comAmbiente('imoveis', async (ambiente) => {
    const { noBanco } = await exigirMembro(ambiente);
    return noBanco((tx) => tx.select({ codigo: listing.codigo }).from(listing));
  }),
);

export const chamadas = {
  ver: async () => {
    const { organizacao, membros } = await orgGet({ data: {} });
    const codigos = (await imoveis()).map((i) => i.codigo).sort();
    return { org: organizacao.id, nome: organizacao.nome, membros: membros.length, codigos };
  },
  criar: (data) => criarMinhaOrganizacao({ data }),
  trocar: (data) => trocarMinhaOrganizacao({ data }),
};
`;

const rota = `import { createFileRoute } from '@tanstack/react-router';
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
`;

// As server functions só entram no manifesto do build se uma tela as referenciar.
const referencia = `import { createFileRoute } from '@tanstack/react-router';
import { chamadas } from '../acoes';

export const Route = createFileRoute('/referencia')({
  component: () => <button onClick={() => void chamadas.ver()}>ver</button>,
});
`;

async function construirSonda() {
  rmSync(probe, { recursive: true, force: true });
  mkdirSync(join(probe, 'src/routes'), { recursive: true });
  copyFileSync(join(app, 'wrangler.jsonc'), join(probe, 'wrangler.jsonc'));
  const arquivos = {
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
    'src/acoes.ts': acoes,
    'src/routes/sonda.ts': rota,
    'src/routes/referencia.tsx': referencia,
  };
  for (const [nome, fonte] of Object.entries(arquivos)) writeFileSync(join(probe, nome), fonte);
  const vite = dirname(createRequire(import.meta.url).resolve('vite/package.json'));
  await promisify(execFile)(
    process.execPath,
    [join(vite, 'bin/vite.js'), 'build', '--config', relative(app, join(probe, 'vite.config.mjs'))],
    { cwd: app, env: { ...process.env, CLOUDFLARE_ENV: 'dev', NODE_ENV: 'production' } },
  );
}

let database: TestDatabase;
let logins: Awaited<ReturnType<typeof connectAs>>[] = [];
let ambiente: ReturnType<typeof montarAuth>;

beforeAll(async () => {
  database = await createTestDatabase();
  logins = await Promise.all(
    (['app', 'auth', 'admin'] as const).map((papel) => connectAs(database.url, papel)),
  );
  const [loginApp, loginAuth, loginAdmin] = logins;
  ambiente = montarAuth(loginAuth!.db, { segredo });
  await construirSonda();
  process.env[HYPERDRIVE_VAR] = loginApp!.url;
  process.env[`${HYPERDRIVE_VAR}_AUTH`] = loginAuth!.url;
  process.env[`${HYPERDRIVE_VAR}_ADMIN`] = loginAdmin!.url;
  await Promise.all([sonda.listen(), construido.listen()]);
});

afterAll(async () => {
  await Promise.all([sonda.close(), construido.close()]);
  delete process.env[HYPERDRIVE_VAR];
  delete process.env[`${HYPERDRIVE_VAR}_AUTH`];
  delete process.env[`${HYPERDRIVE_VAR}_ADMIN`];
  rmSync(probe, { recursive: true, force: true });
  await Promise.all(logins.map((l) => l.close()));
  await database?.drop();
});

type Pessoa = Awaited<ReturnType<typeof contaLogada>> | null;

const cookie = (pessoa: Pessoa) => ({ cookie: pessoa?.nav.headers().get('cookie') ?? '' });

async function chamar(pessoa: Pessoa, fn: string, data?: object) {
  const resposta = await sonda.fetch('/sonda', {
    method: 'POST',
    headers: cookie(pessoa),
    body: JSON.stringify({ fn, data }),
  });
  return (await resposta.json()) as Record<string, unknown>;
}

const tela = (pessoa: Pessoa, caminho: string) =>
  construido.fetch(caminho, { headers: cookie(pessoa), redirect: 'manual' });

const novaOrg = async (pessoa: Pessoa, nome: string) => {
  const dados = { tipo: 'autonomo', nome, creciNumero: '12345', creciUf: 'SP' };
  const criada = await chamar(pessoa, 'criar', dados);
  expect(criada).toEqual({ orgId: expect.any(String) as string });
  return String(criada.orgId);
};

describe('usuário em duas organizações', () => {
  let ana: NonNullable<Pessoa>;
  let bruno: NonNullable<Pessoa>;
  let daAna: string;
  let doBruno: string;
  let alheia: string;

  beforeAll(async () => {
    ana = await contaLogada(ambiente, 'ana@exemplo.test', 'Ana Teste');
    bruno = await contaLogada(ambiente, 'bruno@exemplo.test', 'Bruno Teste');
    const carla = await contaLogada(ambiente, 'carla@exemplo.test', 'Carla Teste');
    // Sem organização, o painel leva à criação.
    const semConta = await tela(ana, '/painel');
    expect(semConta.status).toBe(307);
    expect(semConta.headers.get('location')).toBe('/cadastro/organizacao?redirecionar=%2Fpainel');
    expect((await tela(ana, '/cadastro/organizacao')).status).toBe(200);

    daAna = await novaOrg(ana, 'Ana Corretora');
    doBruno = await novaOrg(bruno, 'Bruno Imoveis');
    alheia = await novaOrg(carla, 'Carla Corretora');
    await database.db
      .insert(membership)
      .values({ orgId: doBruno, userId: ana.userId, papel: 'corretor' });
    await database.db.insert(listing).values([
      { orgId: daAna, responsavelId: ana.userId, codigo: 'ANA1' },
      { orgId: doBruno, responsavelId: bruno.userId, codigo: 'BRU1' },
      { orgId: alheia, responsavelId: carla.userId, codigo: 'CAR1' },
    ]);
  });

  const daPropria = () => ({ org: daAna, nome: 'Ana Corretora', membros: 1, codigos: ['ANA1'] });

  it('vê só os dados da selecionada', async () => {
    expect(await chamar(ana, 'ver')).toEqual(daPropria());
    expect(await chamar(ana, 'trocar', { orgId: doBruno })).toEqual({ orgId: doBruno });
    expect(await chamar(ana, 'ver')).toEqual({
      org: doBruno,
      nome: 'Bruno Imoveis',
      membros: 2,
      codigos: ['BRU1'],
    });
    const painel = await tela(ana, '/painel');
    expect(painel.status).toBe(200);
    expect(await painel.text()).toMatch(/<h1[^>]*>Bruno Imoveis<\/h1>/);

    await chamar(ana, 'trocar', { orgId: daAna });
    expect(await chamar(ana, 'ver')).toEqual(daPropria());
    expect(await (await tela(ana, '/painel')).text()).toMatch(/<h1[^>]*>Ana Corretora<\/h1>/);
  });

  it('não entra em organização de que não faz parte, nem sem sessão', async () => {
    expect(await chamar(ana, 'trocar', { orgId: alheia })).toEqual({ erro: 'sem_permissao' });
    expect(await chamar(ana, 'ver')).toEqual(daPropria());
    expect(await chamar(null, 'ver')).toEqual({ erro: 'nao_autenticado' });
    expect(await chamar(null, 'trocar', { orgId: alheia })).toEqual({ erro: 'nao_autenticado' });
    expect(await chamar(null, 'criar', {})).toEqual({ erro: 'nao_autenticado' });
  });

  it('o admin só existe para o admin com as duas etapas', async () => {
    expect((await tela(bruno, '/admin')).status).toBe(404);
    const virar = (twoFactorEnabled: boolean) =>
      database.db
        .update(user)
        .set({ adminPlataforma: true, twoFactorEnabled })
        .where(eq(user.id, bruno.userId));
    await virar(false);
    for (const caminho of ['/admin', '/painel']) {
      const resposta = await tela(bruno, caminho);
      expect(resposta.headers.get('location'), caminho).toBe('/entrar/duas-etapas');
    }
    expect(await chamar(bruno, 'ver')).toEqual({ erro: 'sem_permissao' });
    await virar(true);
    const admin = await (await tela(bruno, '/admin')).text();
    expect(admin).toContain('data-ok="admin"');
    // A fila do CRECI chega do login `admin`: as organizações daqui estão nela.
    expect(admin).toContain('Carla Corretora');
  });
});
