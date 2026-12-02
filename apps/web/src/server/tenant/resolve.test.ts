import { describe, expect, it, vi } from 'vitest';
import type { HostDirectory, HostOrg } from './directory';
import { resolveTenant } from './resolve';

const org = (slug: string): HostOrg => ({
  orgId: `org-${slug}`,
  slug,
  statusConta: 'teste',
  creciValidado: true,
});
const directory = () => {
  const resolve = vi.fn<HostDirectory['resolve']>((host) =>
    Promise.resolve(host.startsWith('nada') ? null : org(host.split('.')[0] ?? '')),
  );
  return { resolve };
};
const request = (url: string, host?: string) =>
  new Request(url, host ? { headers: { host } } : undefined);

describe('resolveTenant', () => {
  it('cada subdomínio tem a sua organização e a sua chave de cache', async () => {
    const lookup = directory();
    const results = await Promise.all(
      ['alfa', 'beta'].map((slug) =>
        resolveTenant(request(`https://${slug}.imobiliary.com.br/?pagina=2`), lookup),
      ),
    );
    expect(results).toMatchObject([
      {
        status: 'ok',
        context: {
          org: { slug: 'alfa' },
          cacheKey: 'https://alfa.imobiliary.com.br/?pagina=2',
        },
      },
      {
        status: 'ok',
        context: { org: { slug: 'beta' }, cacheKey: 'https://beta.imobiliary.com.br/?pagina=2' },
      },
    ]);
  });

  it('lê o cabeçalho Host e passa o domínio base ao diretório', async () => {
    const lookup = directory();
    const result = await resolveTenant(request('http://interno/', 'Alfa.localhost:5173'), lookup);
    expect(result).toMatchObject({ context: { host: 'alfa.localhost' } });
    await resolveTenant(request('https://marina.com.br/'), lookup);
    expect(lookup.resolve.mock.calls).toEqual([
      ['alfa.localhost', 'localhost'],
      ['marina.com.br', 'imobiliary.com.br'],
    ]);
  });

  it('o domínio raiz não consulta o diretório', async () => {
    const lookup = directory();
    const result = await resolveTenant(request('https://imobiliary.com.br/'), lookup);
    expect(result).toMatchObject({ status: 'ok', context: { org: null } });
    expect(lookup.resolve).not.toHaveBeenCalled();
  });

  it.each(['https://nada.imobiliary.com.br/', 'https://a.b.imobiliary.com.br/'])(
    '%s é desconhecido',
    async (url) => {
      expect(await resolveTenant(request(url), directory())).toEqual({ status: 'desconhecido' });
    },
  );

  it('falha do diretório não vira "desconhecido"', async () => {
    const failing = { resolve: () => Promise.reject(new Error('sem banco')) };
    const result = await resolveTenant(request('https://alfa.imobiliary.com.br/'), failing);
    expect(result.status).toBe('indisponivel');
  });
});
