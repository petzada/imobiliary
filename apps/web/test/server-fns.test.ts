// Server functions de demonstração: cobrem o contrato, funcionam no Worker e nunca levam o stub
// (nem os dados de demonstração) para o bundle do cliente.
import { execFile } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { promisify } from 'node:util';
import { SERVER_FUNCTIONS } from '@imobiliary/shared/contracts';
import { demoExactPoint } from '@imobiliary/shared/stubs';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 });

const app = join(import.meta.dirname, '..');
const domains = readdirSync(join(app, 'src/server'), { withFileTypes: true })
  .filter((entry) => existsSync(join(app, 'src/server', entry.name, 'functions.ts')))
  .map((entry) => entry.name);

describe('cobertura do contrato', () => {
  it('há uma server function por item do §10.5.2, na pasta do domínio', () => {
    for (const name of Object.keys(SERVER_FUNCTIONS)) {
      const [namespace = '', fn = ''] = name.split('.');
      const source = readFileSync(join(app, 'src/server', namespace, 'functions.ts'), 'utf8');
      const id = namespace + fn.charAt(0).toUpperCase() + fn.slice(1);
      expect(source).toContain(`export const ${id} = createServerFn(`);
    }
  });
});

/** Texto que só existe nos stubs e nos dados de demonstração. */
const secrets = [
  'org-demo',
  'demo-desbloqueio',
  'pedido-demo',
  'rascunho-demo',
  'pix-de-demonstracao',
  'contato@exemplo.com.br',
  'Marina Toledo',
  'Rua Monte Casseros',
  String(demoExactPoint('a1')?.lat),
  'STUBS',
];

const files = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(js|mjs|html|json|map)$/.test(file))
    .map((file) => join(dir, file));
const contents = (dir: string) =>
  files(dir)
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');

/** `secrets` tem de faltar no cliente e existir no servidor (senão a busca não prova nada). */
function expectServerOnly(dist: string, onServer: readonly string[]) {
  const client = contents(join(dist, 'client'));
  const server = contents(join(dist, 'server'));
  for (const secret of secrets) expect(client).not.toContain(secret);
  for (const secret of onServer) expect(server).toContain(secret);
  return client;
}

describe('bundle do cliente do app', () => {
  // As rotas públicas já usam os stubs HTTP.
  it('não tem stub nem dado de demonstração', () => {
    expectServerOnly(join(app, 'dist'), ['demo-desbloqueio', 'pedido-demo', 'Marina Toledo']);
  });
});

// Nenhuma tela chama as server functions ainda. A sonda é um app mínimo, montado na hora, cuja
// tela chama todas elas: é o pior caso para o bundle do cliente.
describe('tela que chama todas as server functions', () => {
  const probe = join(app, 'dist/probe');
  const write = (file: string, source: string) => writeFileSync(join(probe, file), source);
  const server = createTestHarness({
    root: probe,
    workers: [{ configPath: 'dist/server/wrangler.json' }],
  });

  beforeAll(async () => {
    rmSync(probe, { recursive: true, force: true });
    mkdirSync(join(probe, 'src/routes'), { recursive: true });
    copyFileSync(join(app, 'wrangler.jsonc'), join(probe, 'wrangler.jsonc'));
    write(
      'vite.config.mjs',
      `import { cloudflare } from '@cloudflare/vite-plugin';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react from '@vitejs/plugin-react';

export default {
  root: import.meta.dirname,
  plugins: [cloudflare({ viteEnvironment: { name: 'ssr' }, inspectorPort: false }), tanstackStart(), react()],
};
`,
    );
    write('src/start.ts', `export { startInstance } from '../../../src/start';\n`);
    // A entrada do Worker é o `main` do wrangler.jsonc.
    write('src/worker.ts', `export { default } from '../../../src/worker';\n`);
    write(
      'src/routes/contexto.ts',
      `import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/contexto')({
  server: {
    handlers: {
      GET: ({ context }) => Response.json({ org: context.org?.slug, cacheKey: context.cacheKey }),
    },
  },
});
`,
    );
    write(
      'src/router.tsx',
      `import { createRouter } from '@tanstack/react-router';
import { routeTree } from './routeTree.gen';
export const getRouter = () => createRouter({ routeTree });
`,
    );
    write(
      'src/routes/__root.tsx',
      `import { createRootRoute, HeadContent, Outlet, Scripts } from '@tanstack/react-router';
export const Route = createRootRoute({
  component: () => (
    <html>
      <head><HeadContent /></head>
      <body><Outlet /><Scripts /></body>
    </html>
  ),
});
`,
    );
    const imports = domains.map(
      (name, i) => `import * as m${i} from '../../../../src/server/${name}/functions';`,
    );
    write(
      'src/routes/probe.tsx',
      `import { createFileRoute } from '@tanstack/react-router';
${imports.join('\n')}
import { adminEnterSupport } from '../../../../src/server/admin/functions';
import { listingsList } from '../../../../src/server/listings/functions';
import { vitrineHeader, vitrineListings } from '../../../../src/server/vitrine/functions';

const all = [${domains.map((_, i) => `m${i}`).join(', ')}].flatMap((m) => Object.values(m));

export const Route = createFileRoute('/probe')({
  loader: async () => ({
    total: all.length,
    painel: (await listingsList({ data: {} })).total,
    corretor: (await vitrineHeader()).corretor.nome,
    pins: (await vitrineListings({ data: { filtros: '' } })).features.length,
    erro: await adminEnterSupport({ data: { orgId: 'org-1' } }).then(
      () => 'sem erro',
      (e: { body?: { code?: string } }) => e.body?.code,
    ),
  }),
  component: Probe,
});

function Probe() {
  const data = Route.useLoaderData();
  const callAll = () => all.forEach((fn) => void (fn as (o: object) => unknown)({ data: {} }));
  return <button onClick={callAll}>{JSON.stringify(data)}</button>;
}
`,
    );
    await promisify(execFile)(
      process.execPath,
      [
        join(dirname(createRequire(import.meta.url).resolve('vite/package.json')), 'bin/vite.js'),
        'build',
        '--config',
        relative(app, join(probe, 'vite.config.mjs')),
      ],
      { cwd: app, env: { ...process.env, CLOUDFLARE_ENV: 'dev', NODE_ENV: 'production' } },
    );
    await server.listen();
  });

  afterAll(async () => {
    await server.close();
    rmSync(probe, { recursive: true, force: true });
  });

  it('as funções respondem no servidor com os dados de demonstração', async () => {
    // A carteira só tem demonstração nas vitrines de demonstração (E07-09).
    const response = await server.fetch('http://marina-toledo.localhost/probe');
    expect(response.status).toBe(200);
    const html = (await response.text()).replaceAll('&quot;', '"');
    const total = Object.keys(SERVER_FUNCTIONS).length + 4; // + as 4 da vitrine
    expect(html).toContain(
      `{"total":${total},"painel":8,"corretor":"Marina Toledo","pins":8,"erro":"suporte_nao_autorizado"}`,
    );
  });

  it('rotas de servidor recebem a organização do host no contexto', async () => {
    for (const slug of ['marina-toledo', 'imoveis-exemplo']) {
      const response = await server.fetch(`http://${slug}.localhost/contexto?a=1`);
      expect(await response.json()).toEqual({
        org: slug,
        cacheKey: `https://${slug}.localhost/contexto?a=1`,
      });
    }
  });

  it('o cliente leva só as chamadas, sem stub nem dado de demonstração', () => {
    expect(expectServerOnly(join(probe, 'dist'), secrets)).toContain('_serverFn');
  });
});
