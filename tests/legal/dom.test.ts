// O coletor e as regras no Chromium, com um exemplo aprovado e um defeito de cada vez.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Esperado } from '@imobiliary/shared/legal';
import { type Browser, chromium, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { checarLegal, checarTela, SEM_ROTAS } from './dom';

// Sobem o Chromium (o passo legal sobe um a cada chamada): com a máquina carregada, os 30 s padrão
// estouram sem haver defeito. O prazo só é gasto inteiro quando há defeito.
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const FICHA = readFileSync(new URL('./fixtures/ficha.html', import.meta.url), 'utf8');
const ESPERADO: Esperado = {
  tipo: 'ficha',
  mapa: true,
  cabecalho: [{ nome: 'Marina Toledo Imóveis (Exemplo)', creci: 'CRECI-SP 000000-F' }],
  ficha: {
    status: 'publicado',
    distancias: true,
    identificacoes: [
      { nome: 'Marina Toledo', creci: 'CRECI-SP 000000-F' },
      { nome: 'Horizonte Exemplo', creci: 'CRECI-SP 111111-J' },
    ],
  },
};

let navegador: Browser;
let page: Page;
beforeAll(async () => {
  navegador = await chromium.launch();
  page = await navegador.newPage();
});
afterAll(() => navegador?.close());

async function regras(html: string, largura = 1440) {
  await page.setViewportSize({ width: largura, height: 900 });
  await page.setContent(html);
  const { violacoes } = await checarTela(page, ESPERADO);
  return [...new Set(violacoes.map((v) => v.regra))];
}

const trocar = (de: string, para: string) => {
  expect(FICHA).toContain(de);
  return FICHA.replace(de, para);
};
const comEstilo = (css: string) => trocar('</style>', `${css}</style>`);

describe('DOM renderizado', () => {
  it.each([1440, 375])('aprova o exemplo a %i px', async (largura) => {
    await page.setViewportSize({ width: largura, height: 900 });
    await page.setContent(FICHA);
    expect(await checarTela(page, ESPERADO)).toEqual({ violacoes: [], semAlvo: [] });
  });

  it.each([
    ['pequeno demais', '#creci-f { font-size: 9px }'],
    ['abaixo de 25% do nome', '#corretor .nome { font-size: 60px }'],
    ['encolhido por transform', '#creci-f { transform: scale(0.5) }'],
    ['com display none', '#creci-f { display: none }'],
    ['invisível', '#creci-f { visibility: hidden }'],
    ['transparente', '#corretor { opacity: 0 }'],
    ['fora da tela', '#creci-f { position: absolute; left: -9999px }'],
    [
      'só para leitor de tela',
      '#creci-f { position: absolute; width: 1px; height: 1px; overflow: hidden }',
    ],
    [
      'cortado por reticências',
      '#creci-f { width: 60px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis }',
    ],
  ])('reprova CRECI %s', async (_, css) => {
    expect(await regras(comEstilo(css))).toContain('creci');
  });

  it('reprova CRECI que some só no celular', async () => {
    const html = comEstilo('@media (max-width: 500px) { .creci { display: none } }');
    expect(await regras(html)).toEqual([]);
    expect(await regras(html, 375)).toEqual(['creci']);
  });

  it('aprova tela cheia com o body sem altura', async () => {
    const html = comEstilo('body { overflow: hidden; height: 0; padding: 0 }');
    expect(await regras(html)).toEqual([]);
  });

  it('mede o logotipo usado no lugar do nome', async () => {
    const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const logo = (altura: number) =>
      trocar(
        '<p class="nome">Marina Toledo Imóveis (Exemplo)</p>',
        `<img data-legal="nome" alt="Marina Toledo Imóveis (Exemplo)" src="${gif}" width="200" height="${altura}">`,
      );
    expect(await regras(logo(40))).toEqual([]);
    expect(await regras(logo(80))).toEqual(['creci']);
  });

  it.each([
    ['sem rótulo na lista', '250 m linha reta', '250 m', 'distancia'],
    ['com rótulo escondido', '<small>linha reta', '<small hidden>linha reta', 'distancia'],
    ['no texto do corretor', 'em linha reta do parque', 'do parque', 'distancia'],
    ['colada em outra tag', '250 m linha reta', '250 <small>m</small>', 'distancia'],
    ['com medida inventada', 'data-medida="altitude"', 'data-medida="outra"', 'distancia'],
    ['preço em vendido', '<strong>Vendido</strong>', '<strong>Vendido</strong> R$ 1', 'anuncio'],
    [
      'contato em vendido',
      'href="/imovel">Ver fotos',
      'href="tel:+5511900000000">Ver fotos',
      'anuncio',
    ],
    ['vendido sem selo', '<strong>Vendido</strong>', '', 'anuncio'],
    ['mapa sem atribuição', 'Overture Maps', '', 'atribuicao'],
    ['ficha sem marcação', 'data-legal="ficha"', '', 'creci'],
  ])('reprova %s', async (_, de, para, regra) => {
    expect(await regras(trocar(de, para))).toContain(regra);
  });
});

describe('passo legal', () => {
  it('sem rota registrada diz que não há alvo e não aprova', async () => {
    const log: string[] = [];
    expect(await checarLegal('', { rotas: [], log: (t: string) => log.push(t) })).toBe('sem alvo');
    expect(log).toEqual([SEM_ROTAS]);
  });

  it('confere as rotas servidas, no host da organização, e reprova a defeituosa', async () => {
    const hosts = new Set<string>();
    const servidor = createServer((pedido, resposta) => {
      hosts.add(pedido.headers.host!.split(':')[0]!);
      resposta.setHeader('content-type', 'text/html; charset=utf-8');
      resposta.end(pedido.url === '/boa' ? FICHA : '<main>ok</main>');
    });
    await new Promise<void>((pronto) => servidor.listen(0, pronto));
    const base = `http://localhost:${(servidor.address() as AddressInfo).port}`;
    const log: string[] = [];
    const rodar = (caminho: string) =>
      checarLegal(base, {
        rotas: [{ ...ESPERADO, caminho, org: 'marina-toledo' }],
        larguras: [1024],
        log: (t: string) => log.push(t),
      });
    try {
      expect(await rodar('/boa')).toBe('ok');
      expect(await rodar('/vazia')).toBe('FALHOU');
    } finally {
      servidor.closeAllConnections();
      servidor.close();
    }
    expect([...hosts]).toEqual(['marina-toledo.localhost']);
    expect(log.join('\n')).toContain('não há data-legal="ficha" visível');
  });
});
