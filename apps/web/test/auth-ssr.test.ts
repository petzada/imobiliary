// As telas de entrada no Worker construído, sem banco nem variáveis: renderizam no servidor
// e a API fica fechada.
import { join } from 'node:path';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { destinoSeguro } from '../src/server/auth/regras';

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
  ['/entrar', 'Entrar'],
  ['/entrar/codigo', 'Código de verificação'],
  ['/cadastro', 'Criar conta'],
  ['/recuperar-senha', 'Recuperar senha'],
  ['/nova-senha', 'Link inválido ou vencido'],
  ['/verificar-email?confirmado=1', 'E-mail confirmado'],
])('tela %s', (path, titulo) => {
  it('chega renderizada do servidor, sem Google quando não há credencial', async () => {
    const response = await server.fetch(path);
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain(`<title>`);
    expect(html).toMatch(new RegExp(`<h1[^>]*>${titulo}</h1>`));
    expect(html).not.toContain('Continuar com Google');
  });
});

describe('sem segredo configurado', () => {
  it('a API de autenticação não atende', async () => {
    const response = await server.fetch('/api/auth/ok');
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: 'servico_indisponivel' });
  });
});

describe('destino depois de entrar', () => {
  it('fica no próprio site', () => {
    expect(destinoSeguro('/imoveis?pagina=2')).toBe('/imoveis?pagina=2');
    for (const fora of [
      '//golpe.example',
      '/\\golpe.example',
      'https://golpe.example',
      '/\t/x',
      1,
    ]) {
      expect(destinoSeguro(fora)).toBe('/painel');
    }
  });
});
