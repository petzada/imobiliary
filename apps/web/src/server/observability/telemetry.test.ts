import { describe, expect, it, vi } from 'vitest';
import { createLimiter, handleTelemetry, type TelemetryDeps } from './telemetry';

const HOST = 'alfa.imobiliary.com.br';

const deps = (over: Partial<TelemetryDeps> = {}) => {
  const capture = vi.fn(() => Promise.resolve());
  const captureException = vi.fn(() => Promise.resolve());
  return {
    capture,
    captureException,
    context: {
      host: HOST,
      org: { orgId: 'org-alfa', slug: 'alfa', statusConta: 'teste' as const, creciValidado: true },
    },
    analytics: { capture },
    tracker: { captureException },
    identify: vi.fn(() => Promise.resolve<string | null>('usuario-1')),
    defer: vi.fn(),
    allow: () => true,
    ...over,
  };
};

const visit = { visita: 'visita-de-teste' };
const view = (rota: string) => ({ tipo: 'pagina', rota, ...visit });
const request = (body: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://${HOST}/api/telemetria`, {
    method: 'POST',
    headers: { 'sec-fetch-site': 'same-origin', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('evento de página', () => {
  it('na vitrine é anônimo, com org_id, e nem consulta a sessão (D28)', async () => {
    const d = deps();
    const response = await handleTelemetry(request(view('/(vitrine)/imovel/$id')), d);
    expect(response.status).toBe(204);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(d.identify).not.toHaveBeenCalled();
    expect(d.capture).toHaveBeenCalledWith({
      event: '$pageview',
      distinctId: 'anon-visita-de-teste',
      identified: false,
      properties: {
        org_id: 'org-alfa',
        org_slug: 'alfa',
        area: 'vitrine',
        rota: '/(vitrine)/imovel/$id',
        $host: HOST,
        $pathname: '/imovel/$id',
        $current_url: `https://${HOST}/imovel/$id`,
      },
    });
  });

  it('no painel logado identifica o usuário', async () => {
    const d = deps();
    await handleTelemetry(request(view('/(painel)/leads/')), d);
    expect(d.capture).toHaveBeenCalledWith(
      expect.objectContaining({ distinctId: 'usuario-1', identified: true }),
    );
  });

  it('no painel sem sessão continua anônimo', async () => {
    const d = deps({ identify: () => Promise.resolve(null) });
    await handleTelemetry(request(view('/(painel)/entrar/')), d);
    expect(d.capture).toHaveBeenCalledWith(
      expect.objectContaining({ distinctId: 'anon-visita-de-teste', identified: false }),
    );
  });
});

describe('erro do navegador', () => {
  it('vai ao rastreador com org_id', async () => {
    const d = deps();
    const body = { tipo: 'erro', rota: '__root__', nome: 'TypeError', mensagem: 'x', ...visit };
    expect((await handleTelemetry(request(body), d)).status).toBe(204);
    expect(d.captureException).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'TypeError', message: 'x' }),
      expect.objectContaining({ org_id: 'org-alfa', runtime: 'navegador' }),
    );
  });
});

describe('endereço público', () => {
  it.each([
    ['de outro site', 403, request(view('/'), { 'sec-fetch-site': 'cross-site' })],
    [
      'sem origem',
      403,
      new Request(`https://${HOST}/api/telemetria`, { method: 'POST', body: '{}' }),
    ],
    ['grande demais', 413, request('x'.repeat(20_000))],
    ['que não é JSON', 400, request('oi')],
    ['com URL no lugar da rota', 400, request(view('/imovel?email=a@exemplo.test'))],
    ['de tipo desconhecido', 400, request({ ...view('/'), tipo: 'outro' })],
  ])('recusa pedido %s', async (_, status, incoming) => {
    const d = deps();
    expect((await handleTelemetry(incoming, d)).status).toBe(status);
    expect(d.defer).not.toHaveBeenCalled();
  });

  it('aceita pelo Origin quando o navegador não manda sec-fetch-site', async () => {
    const incoming = new Request(`https://${HOST}/api/telemetria`, {
      method: 'POST',
      headers: { origin: `https://${HOST}` },
      body: JSON.stringify(view('/(site)/')),
    });
    expect((await handleTelemetry(incoming, deps())).status).toBe(204);
  });

  it('tem teto por janela, separado por tipo', async () => {
    let time = 100_000;
    const allow = createLimiter({ pagina: 1, erro: 1 }, 1000, () => time);
    const status = async () =>
      (await handleTelemetry(request(view('/(site)/')), deps({ allow }))).status;
    expect([await status(), await status()]).toEqual([204, 429]);
    expect(allow('erro')).toBe(true);
    time += 1000;
    expect(await status()).toBe(204);
  });
});
