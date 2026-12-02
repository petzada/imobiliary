// Apoio dos specs da vitrine (E07): a vitrine de demonstração, as larguras da E07-01 e as
// conferências que toda tela repete (regras legais e axe).
import AxeBuilder from '@axe-core/playwright';
import type { Esperado } from '@imobiliary/shared/legal';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { checarTela } from '../../legal/dom';
import { expect } from '../fixtures';

export const LARGURAS = [
  [1440, 900],
  [1024, 768],
  [768, 1024],
  [375, 812],
] as const;

export const CABECALHO = { nome: 'Marina Toledo Imóveis (Exemplo)', creci: 'CRECI-SP 000000-F' };
export const VITRINE: Esperado = { tipo: 'vitrine', cabecalho: [CABECALHO] };

/** A vitrine de demonstração no seu subdomínio (`/` é a carteira). */
export function enderecoDaVitrine(baseURL: string | undefined, caminho = '/'): string {
  const url = new URL(caminho, baseURL);
  url.hostname = 'marina-toledo.localhost';
  return url.href;
}

/**
 * Abre a tela sem o mapa: o manifesto dos tiles é recusado, como numa máquina sem o Worker de
 * tiles. A lista é o caminho completo (RNF-40) e o resultado não depende da GPU.
 */
export async function abrirSemMapa(page: Page, baseURL: string | undefined, caminho = '/') {
  const erros: string[] = [];
  page.on('pageerror', (erro) => erros.push(erro.message));
  page.on('response', (r) => {
    if (r.url().includes('/assets/') && r.status() >= 400) erros.push(`${r.status()} ${r.url()}`);
  });
  await page.route('**/coverage.json', (rota) => rota.abort());
  const resposta = await page.goto(enderecoDaVitrine(baseURL, caminho), {
    waitUntil: 'networkidle',
  });
  expect(resposta?.status()).toBe(200);
  return erros;
}

/** O celular do projeto `celular` só confere a largura de celular, e vice-versa. */
export const larguraDoProjeto = (largura: number, isMobile: boolean | undefined) =>
  largura < 768 === Boolean(isMobile);

export async function semSobreposicao(pecas: Record<string, Locator>, largura: number) {
  const caixas = await Promise.all(
    Object.entries(pecas).map(async ([nome, peca]) => {
      await expect(peca, nome).toBeVisible();
      const caixa = await peca.boundingBox();
      return { nome, ...caixa! };
    }),
  );
  for (const a of caixas) {
    expect(a.x, `${a.nome} dentro da tela`).toBeGreaterThanOrEqual(0);
    expect(a.x + a.width, `${a.nome} dentro da tela`).toBeLessThanOrEqual(largura + 0.5);
    for (const b of caixas) {
      if (a === b) continue;
      const separadas =
        a.x + a.width <= b.x + 0.5 ||
        b.x + b.width <= a.x + 0.5 ||
        a.y + a.height <= b.y + 0.5 ||
        b.y + b.height <= a.y + 0.5;
      expect(separadas, `${a.nome} sobre ${b.nome}`).toBe(true);
    }
  }
}

export async function conferirLegal(page: Page, esperado: Esperado = VITRINE) {
  expect((await checarTela(page, esperado)).violacoes).toEqual([]);
}

export async function conferirAxe(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([]);
}

export async function capturar(page: Page, info: TestInfo, nome: string) {
  await info.attach(nome, { body: await page.screenshot(), contentType: 'image/png' });
}
