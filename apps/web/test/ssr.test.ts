// Sobe o Worker construído no workerd local (mesmo motor do `wrangler dev`), com R2,
// filas e Hyperdrive simulados e nenhum banco no ar.
import { join } from 'node:path';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Os testes sobem o workerd: folga para máquina carregada.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const server = createTestHarness({
  root: join(import.meta.dirname, '..'),
  workers: [{ configPath: 'dist/server/wrangler.json' }],
});

beforeAll(async () => {
  await server.listen();
});
afterAll(() => server.close());

describe.each([
  ['/', 'site'],
  ['/vitrine', 'vitrine'],
])('rota %s', (path, id) => {
  it('responde com HTML renderizado no servidor', async () => {
    const response = await server.fetch(path);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    const html = await response.text();
    expect(html).toContain('<html lang="pt-BR">');
    expect(html).toContain(`<main data-ok="${id}">ok</main>`);
  });
});

// Guarda do painel e do admin (E09-02): sem cookie, vai para a entrada sem abrir o banco.
// Com sessão: org-server-fns.test.ts.
describe.each([
  '/painel',
  '/onboarding',
  '/perfil',
  '/imoveis',
  '/leads',
  '/visitas',
  '/equipe',
  '/importar',
  '/plano',
  '/dominio',
  '/ajuda',
  '/cadastro/organizacao',
  '/admin',
])('rota protegida %s', (path) => {
  it('sem sessão leva à entrada e volta depois', async () => {
    const response = await server.fetch(path, { redirect: 'manual' });
    expect(response.status).toBe(307);
    const destino = `/entrar?redirecionar=${encodeURIComponent(path)}`;
    expect(response.headers.get('location')).toBe(destino);
  });
});

describe('grupo api/', () => {
  it('responde em /api/health', async () => {
    const response = await server.fetch('/api/health');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });
});

describe('endereço sem rota', () => {
  it('responde 404', async () => {
    const response = await server.fetch('/nao-existe');
    expect(response.status).toBe(404);
    expect(await response.text()).toContain('Página não encontrada');
  });
});
