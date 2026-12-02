// As server functions `ai.*` no Worker, com sessão real e os logins dos papéis. Nenhuma tela as
// chama ainda, então uma sonda (app mínimo, como em test/org-server-fns.test.ts) faz as chamadas.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { promisify } from 'node:util';

import { aiJob, listing } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { eq } from 'drizzle-orm';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { HYPERDRIVE_VAR } from '../../../../../scripts/local-env.mjs';
import { contaLogada, montarAuth } from '../../../test/auth-apoio';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 300_000 });
vi.spyOn(console, 'info').mockImplementation(() => undefined);

const app = join(import.meta.dirname, '../../..');
const probe = join(app, 'dist/probe-ai');
const segredo = randomBytes(32).toString('base64url');
const sonda = createTestHarness({
  root: probe,
  workers: [
    {
      configPath: 'dist/server/wrangler.json',
      vars: { AUTH_MODO: 'local', BETTER_AUTH_SECRET: segredo },
    },
  ],
});

const acoes = `import { createServerFn } from '@tanstack/react-start';
import { aiAnalyzePhotos, aiGenerateText, aiUsage } from '../../../src/server/ai/functions';
import { criarMinhaOrganizacao } from '../../../src/server/org/funcoes';

export const chamadas = {
  criar: (data) => criarMinhaOrganizacao({ data }),
  texto: (data) => aiGenerateText({ data }),
  fotos: (data) => aiAnalyzePhotos({ data }),
  uso: (data) => aiUsage({ data }),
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
  component: () => <button onClick={() => void chamadas.uso({})}>uso</button>,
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
  logins = await Promise.all([connectAs(database.url, 'app'), connectAs(database.url, 'auth')]);
  const [loginApp, loginAuth] = logins;
  ambiente = montarAuth(loginAuth!.db, { segredo });
  await construirSonda();
  process.env[HYPERDRIVE_VAR] = loginApp!.url;
  process.env[`${HYPERDRIVE_VAR}_AUTH`] = loginAuth!.url;
  await sonda.listen();
});

afterAll(async () => {
  await sonda.close();
  delete process.env[HYPERDRIVE_VAR];
  delete process.env[`${HYPERDRIVE_VAR}_AUTH`];
  rmSync(probe, { recursive: true, force: true });
  await Promise.all(logins.map((l) => l.close()));
  await database?.drop();
});

type Pessoa = Awaited<ReturnType<typeof contaLogada>>;

async function chamar(pessoa: Pessoa | null, fn: string, data: object = {}) {
  const resposta = await sonda.fetch('/sonda', {
    method: 'POST',
    headers: { cookie: pessoa?.nav.headers().get('cookie') ?? '' },
    body: JSON.stringify({ fn, data }),
  });
  return (await resposta.json()) as Record<string, unknown>;
}

async function comImovel(email: string, nome: string) {
  const pessoa = await contaLogada(ambiente, email, nome);
  const dados = { tipo: 'autonomo', nome, creciNumero: '12345', creciUf: 'SP' };
  const { orgId } = (await chamar(pessoa, 'criar', dados)) as { orgId: string };
  const [imovel] = await database.db
    .insert(listing)
    .values({ orgId, responsavelId: pessoa.userId, codigo: 'IA1' })
    .returning();
  return { pessoa, orgId, listingId: imovel!.id };
}

describe('server functions ai.*', () => {
  it('sem sessão, nenhuma responde', async () => {
    for (const fn of ['texto', 'fotos', 'uso']) {
      expect(await chamar(null, fn, { listingId: 'a1' })).toEqual({ erro: 'nao_autenticado' });
    }
  });

  it('pedem à fila na organização da sessão e mostram o uso dela', async () => {
    const ana = await comImovel('ia-ana@exemplo.test', 'Ana Corretora');
    const bruno = await comImovel('ia-bruno@exemplo.test', 'Bruno Imoveis');
    const { listingId } = ana;

    // `pendente` só volta se a publicação na fila deu certo.
    const texto = await chamar(ana.pessoa, 'texto', { listingId, tom: 'acolhedor' });
    expect(texto).toMatchObject({ tipo: 'texto', status: 'pendente', listingId });
    const fotos = await chamar(ana.pessoa, 'fotos', { listingId });
    expect(fotos).toMatchObject({ tipo: 'fotos', status: 'pendente' });

    const gravados = await database.db.select().from(aiJob).where(eq(aiJob.listingId, listingId));
    expect(gravados.map((job) => [job.orgId, job.userId])).toEqual([
      [ana.orgId, ana.pessoa.userId],
      [ana.orgId, ana.pessoa.userId],
    ]);
    const uso = await chamar(ana.pessoa, 'uso', { listingId });
    expect(uso).toMatchObject({ textos: { usados: 1, limite: 100 }, alerta: false });
    expect(uso.trabalhos).toHaveLength(2);

    // O imóvel de outra organização não existe para quem está na sua.
    expect(await chamar(bruno.pessoa, 'texto', { listingId })).toEqual({ erro: 'nao_encontrado' });
    expect(await chamar(bruno.pessoa, 'uso', { listingId })).toMatchObject({
      textos: { usados: 0 },
      trabalhos: [],
    });
    // Organização enviada pela tela é campo a mais.
    expect(await chamar(bruno.pessoa, 'texto', { listingId, orgId: ana.orgId })).toEqual({
      erro: 'validacao',
    });
  });

  it('no teto da conta, a recusa chega com o código do limite', async () => {
    const carla = await comImovel('ia-carla@exemplo.test', 'Carla Corretora');
    await database.db.insert(aiJob).values({
      orgId: carla.orgId,
      tipo: 'texto',
      modelo: 'claude-haiku-5-5',
      status: 'concluido',
      custoEstimado: 3,
    });
    const { listingId } = carla;
    expect(await chamar(carla.pessoa, 'texto', { listingId })).toEqual({ erro: 'limite_ia' });
  });
});
