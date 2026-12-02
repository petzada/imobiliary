// Painel instalável (E09-05): manifesto, ícones, o service worker (num contexto isolado, com
// cache e rede falsos) e o que o app construído serve no domínio raiz e na vitrine.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { gerar, lerTokens } from '../scripts/gera-pwa.mjs';
import { COR_DO_TEMA } from '../src/routes/(painel)/-pwa/CabecalhoPwa';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const app = join(import.meta.dirname, '..');
const publico = (caminho: string) => readFileSync(join(app, 'public', caminho));
const worker = publico('sw-painel.js').toString();

interface Icone {
  src: string;
  sizes: string;
  type: string;
  purpose: string;
}
const manifesto = JSON.parse(publico('pwa/painel.webmanifest').toString()) as Record<
  string,
  unknown
> & { icons: Icone[] };

/** Largura e altura no cabeçalho IHDR. */
const medidas = (png: Buffer) => `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;

describe('manifesto e ícones', () => {
  it('estão em dia com os tokens (`pnpm --filter @imobiliary/web pwa`)', () => {
    const gerados = gerar();
    expect(readdirSync(join(app, 'public/pwa')).sort()).toEqual(
      Object.keys(gerados)
        .map((c) => c.replace('pwa/', ''))
        .sort(),
    );
    for (const [caminho, conteudo] of Object.entries(gerados)) {
      expect(Buffer.from(conteudo).equals(publico(caminho)), caminho).toBe(true);
    }
  });

  it('tem o que o Chrome e o Safari pedem para instalar', () => {
    expect(manifesto).toMatchObject({
      name: 'Imobiliary',
      short_name: 'Imobiliary',
      start_url: '/painel',
      scope: '/',
      display: 'standalone',
      lang: 'pt-BR',
    });
    for (const icone of manifesto.icons) {
      expect(medidas(publico(icone.src.slice(1))), icone.src).toBe(icone.sizes);
      expect(icone.type).toBe('image/png');
    }
    expect(manifesto.icons.map((i) => `${i.sizes} ${i.purpose}`)).toEqual([
      '192x192 any',
      '512x512 any',
      '512x512 maskable',
    ]);
    expect(medidas(publico('pwa/apple-touch-icon.png'))).toBe('180x180');
  });

  it('usa as cores dos tokens também nos metadados e na tela sem conexão', () => {
    const { fundo, tinta, acao } = lerTokens();
    expect([manifesto.theme_color, manifesto.background_color, COR_DO_TEMA]).toEqual([
      fundo,
      fundo,
      fundo,
    ]);
    expect(new Set(worker.match(/#[0-9a-f]{6}/gi))).toEqual(new Set([fundo, tinta, acao]));
  });
});

const ORIGEM = 'https://imobiliary.com.br';

type Ouvinte = (evento: Record<string, unknown>) => void;

function carregarWorker() {
  const ouvintes: Record<string, Ouvinte> = {};
  const guardado = new Map<string, Response>();
  const url = (pedido: string | { url: string }) =>
    typeof pedido === 'string' ? new URL(pedido, ORIGEM).href : pedido.url;
  const cache = {
    match: (pedido: { url: string }) => Promise.resolve(guardado.get(url(pedido))?.clone()),
    put: (pedido: { url: string }, resposta: Response) => {
      guardado.set(url(pedido), resposta);
      return Promise.resolve();
    },
    addAll: (caminhos: string[]) => {
      for (const caminho of caminhos) guardado.set(url(caminho), new Response('inicial'));
      return Promise.resolve();
    },
    keys: () => Promise.resolve([...guardado.keys()].map((u) => ({ url: u }))),
    delete: (pedido: { url: string }) => Promise.resolve(guardado.delete(url(pedido))),
  };
  const rede = vi.fn<(pedido: unknown) => Promise<Response>>();
  const mostrar = vi.fn(() => Promise.resolve());
  const abrir = vi.fn(() => Promise.resolve());
  const janelas: { url: string; focus: () => Promise<void> }[] = [];
  const self = {
    location: { origin: ORIGEM },
    addEventListener: (tipo: string, ouvinte: Ouvinte) => (ouvintes[tipo] = ouvinte),
    skipWaiting: () => Promise.resolve(),
    registration: { showNotification: mostrar },
    clients: {
      claim: () => Promise.resolve(),
      matchAll: () => Promise.resolve(janelas),
      openWindow: abrir,
    },
  };
  const caches = {
    open: () => Promise.resolve(cache),
    keys: () => Promise.resolve(['painel-shell-v0', 'painel-shell-v1', 'outro']),
    delete: vi.fn(() => Promise.resolve(true)),
  };
  runInNewContext(worker, { self, caches, fetch: rede, URL, Response });

  /** Dispara um evento e espera o que o worker prometeu. */
  async function disparar(tipo: string, extra: Record<string, unknown> = {}) {
    const promessas: unknown[] = [];
    ouvintes[tipo]!({ waitUntil: (p: unknown) => promessas.push(p), ...extra });
    await Promise.all(promessas);
  }
  /** `undefined`: o worker não tocou no pedido, que segue direto para a rede. */
  function pedir(caminho: string, { mode = 'cors', method = 'GET' } = {}) {
    let resposta: Promise<Response> | undefined;
    ouvintes.fetch!({
      request: { url: url(caminho), mode, method },
      respondWith: (r: Promise<Response>) => (resposta = r),
    });
    return resposta;
  }
  return { guardado, rede, mostrar, abrir, janelas, caches, disparar, pedir };
}

const resposta = (corpo: string, headers: Record<string, string> = {}, status = 200) =>
  Promise.resolve(
    new Response(corpo, {
      status,
      headers: { 'content-type': 'text/javascript', ...headers },
    }),
  );

describe('service worker', () => {
  it('instala com o essencial e apaga só os caches antigos do painel', async () => {
    const sw = carregarWorker();
    await sw.disparar('install');
    expect([...sw.guardado.keys()].map((u) => new URL(u).pathname)).toEqual([
      '/pwa/painel.webmanifest',
      '/pwa/icone-192.png',
      '/pwa/selo-96.png',
    ]);
    await sw.disparar('activate');
    expect(sw.caches.delete.mock.calls).toEqual([['painel-shell-v0']]);
  });

  it('nunca guarda páginas: vão à rede, e sem rede aparece "Sem conexão"', async () => {
    const sw = carregarWorker();
    sw.rede.mockImplementation(() => resposta('<p>dados privados</p>', {}));
    for (const tela of ['/painel', '/leads/abc', '/entrar?redirecionar=/painel']) {
      expect(await (await sw.pedir(tela, { mode: 'navigate' }))!.text()).toContain('privados');
    }
    expect(sw.guardado.size).toBe(0);

    sw.rede.mockImplementation(() => Promise.reject(new TypeError('sem rede')));
    const fora = (await sw.pedir('/painel', { mode: 'navigate' }))!;
    expect(fora.status).toBe(503);
    expect(await fora.text()).toContain('Sem conexão');
  });

  it('cobre todas as telas do painel', () => {
    const sw = carregarWorker();
    sw.rede.mockImplementation(() => resposta('ok'));
    const telas = readdirSync(join(app, 'src/routes/(painel)'))
      .filter((nome) => !nome.startsWith('-') && nome !== 'route.tsx')
      .map((nome) => `/${nome.replace('.tsx', '')}`);
    for (const tela of telas) expect(sw.pedir(tela, { mode: 'navigate' }), tela).toBeDefined();
  });

  it('não toca em dados, API, vitrine, outros sites nem envios', () => {
    const sw = carregarWorker();
    for (const caminho of [
      '/_serverFn/abc',
      '/api/auth/get-session',
      '/api/v1/vitrine/listings.geojson',
      '/demo/fotos/f00.jpg',
      '/assets/app.js?org=1',
      'https://outro.exemplo.com/assets/app.js',
    ]) {
      expect(sw.pedir(caminho), caminho).toBeUndefined();
    }
    for (const pagina of ['/', '/vitrine', '/imovel/abc', '/admin']) {
      expect(sw.pedir(pagina, { mode: 'navigate' }), pagina).toBeUndefined();
    }
    expect(sw.pedir('/assets/app.js', { method: 'POST' })).toBeUndefined();
    expect(sw.rede).not.toHaveBeenCalled();
  });

  it('guarda os arquivos do build e depois responde sem rede', async () => {
    const sw = carregarWorker();
    sw.rede.mockImplementation(() => resposta('codigo'));
    await sw.pedir('/assets/app-1a2b.js');
    sw.rede.mockImplementation(() => Promise.reject(new TypeError('sem rede')));
    expect(await (await sw.pedir('/assets/app-1a2b.js'))!.text()).toBe('codigo');
    expect(sw.rede).toHaveBeenCalledTimes(1);
  });

  it('não guarda erro, HTML nem resposta marcada como privada', async () => {
    const sw = carregarWorker();
    const recusadas: [Record<string, string>, number][] = [
      [{}, 404],
      [{ 'content-type': 'text/html; charset=utf-8' }, 200],
      [{ 'cache-control': 'private, max-age=60' }, 200],
      [{ 'cache-control': 'no-store' }, 200],
    ];
    for (const [headers, status] of recusadas) {
      sw.rede.mockImplementation(() => resposta('x', headers, status));
      await sw.pedir('/assets/estranho.js');
    }
    expect(sw.guardado.size).toBe(0);
  });

  it('limita o cache, saindo os mais antigos', async () => {
    const sw = carregarWorker();
    sw.rede.mockImplementation(() => resposta('x'));
    for (let i = 0; i < 125; i++) await sw.pedir(`/assets/${i}.js`);
    expect(sw.guardado.size).toBe(120);
    expect(sw.guardado.has(`${ORIGEM}/assets/4.js`)).toBe(false);
  });

  it('mostra o aviso recebido e só abre endereços do próprio site', async () => {
    const sw = carregarWorker();
    const push = (corpo: unknown) =>
      sw.disparar('push', { data: { json: () => JSON.parse(String(corpo)) as unknown } });
    const aviso = { titulo: 'Novo contato', texto: 'Casa no Centro', caminho: '/leads' };
    await push(JSON.stringify(aviso));
    expect(sw.mostrar).toHaveBeenLastCalledWith(
      'Novo contato',
      expect.objectContaining({ body: 'Casa no Centro', data: { url: `${ORIGEM}/leads` } }),
    );
    for (const caminho of ['//malicioso.exemplo/x', 'https://malicioso.exemplo/x', 7]) {
      await push(JSON.stringify({ ...aviso, caminho }));
      expect(sw.mostrar).toHaveBeenLastCalledWith(
        'Novo contato',
        expect.objectContaining({ data: { url: `${ORIGEM}/painel` } }),
      );
    }
    await push('isto não é JSON');
    expect(sw.mostrar).toHaveBeenLastCalledWith(
      'Imobiliary',
      expect.objectContaining({ body: 'Novo aviso' }),
    );
  });

  it('o toque abre a tela do aviso, sem trocar outra janela aberta', async () => {
    const sw = carregarWorker();
    const focar = vi.fn(() => Promise.resolve());
    const tocar = (caminho: string) =>
      sw.disparar('notificationclick', {
        notification: { close: () => undefined, data: { url: `${ORIGEM}${caminho}` } },
      });
    sw.janelas.push({ url: `${ORIGEM}/imoveis`, focus: focar });
    await tocar('/leads');
    expect(sw.abrir).toHaveBeenCalledWith(`${ORIGEM}/leads`);
    await tocar('/imoveis');
    expect(focar).toHaveBeenCalledOnce();
    expect(sw.abrir).toHaveBeenCalledOnce();
  });
});

describe('app construído', () => {
  const server = createTestHarness({
    root: app,
    workers: [{ configPath: 'dist/server/wrangler.json' }],
  });
  beforeAll(async () => {
    await server.listen();
  });
  afterAll(() => server.close());

  it('serve o manifesto, o worker e os ícones', async () => {
    for (const [caminho, tipo] of [
      ['/pwa/painel.webmanifest', 'application/manifest+json'],
      ['/sw-painel.js', 'javascript'],
      ['/pwa/icone-512.png', 'image/png'],
      ['/pwa/apple-touch-icon.png', 'image/png'],
    ] as const) {
      const r = await server.fetch(caminho);
      expect(r.status, caminho).toBe(200);
      expect(r.headers.get('content-type'), caminho).toContain(tipo);
    }
  });

  it('só as telas do painel no domínio raiz anunciam o manifesto', async () => {
    const html = async (alvo: string) => {
      const r = await server.fetch(alvo);
      expect(r.status, alvo).toBe(200);
      return r.text();
    };
    const painel = await html('/entrar');
    // No `<head>` já no HTML do servidor: o Safari lê dali ao adicionar à tela inicial.
    const cabeca = painel.slice(0, painel.indexOf('</head>'));
    expect(cabeca).toContain('rel="manifest" href="/pwa/painel.webmanifest"');
    expect(cabeca).toContain('rel="apple-touch-icon"');
    expect(cabeca).toContain(`name="theme-color" content="${COR_DO_TEMA}"`);
    for (const alvo of [
      '/',
      '/vitrine',
      'http://marina-toledo.localhost/',
      'http://marina-toledo.localhost/entrar',
    ]) {
      const pagina = await html(alvo);
      expect(pagina, alvo).not.toContain('rel="manifest"');
      expect(pagina, alvo).not.toContain('painel.webmanifest');
      expect(pagina, alvo).not.toContain('sw-painel');
    }
  });
});
