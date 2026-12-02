// E07-02: lista, filtros na URL, ordenação, seleção e estados (RF-04, RF-05, RF-20; fluxo 7.2).
// Sem o mapa: a lista é o caminho completo (RNF-40). A sincronia com os pins é do laboratório do
// mapa (packages/map/lab/listings.mjs) e das capturas com o Worker de tiles no ar.
import { expect, test } from '../fixtures';
import { abrirSemMapa, capturar, conferirAxe, conferirLegal, enderecoDaVitrine } from './apoio';

const cards = (page: import('@playwright/test').Page) =>
  page.getByRole('region', { name: 'Imóveis' }).locator('[data-legal="anuncio"]:visible');

test('fluxo 7.2: filtra locação com 2+ quartos, a URL guarda e reabre igual', async ({
  page,
  baseURL,
}, info) => {
  const erros = await abrirSemMapa(page, baseURL);
  const lista = page.getByRole('region', { name: 'Imóveis' });
  await expect(lista.getByRole('heading', { name: '8 imóveis' })).toBeVisible();

  await lista.getByRole('button', { name: 'Locação' }).click();
  await expect(lista.getByRole('heading', { name: '3 imóveis' })).toBeVisible();
  await expect(page).toHaveURL(/\?finalidade=locacao$/);
  await expect(lista.getByRole('button', { name: 'Locação' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await lista.getByRole('button', { name: /^Filtros/ }).click();
  const painel = page.getByRole('dialog', { name: 'Filtros' });
  await painel
    .getByRole('radiogroup', { name: 'Quartos' })
    .getByRole('radio', { name: '2+' })
    .click();
  await expect(painel.getByRole('button', { name: 'Ver 2 imóveis' })).toBeVisible();
  await conferirAxe(page);
  await capturar(page, info, 'filtros-abertos');
  await painel.getByRole('button', { name: 'Ver 2 imóveis' }).click();
  await expect(painel).toBeHidden();

  await expect(page).toHaveURL(/\?finalidade=locacao&quartos=2$/);
  await expect(cards(page)).toHaveCount(2);
  await expect(cards(page).first()).toContainText('R$ 3.900/mês');
  await expect(lista.getByRole('button', { name: 'Filtros · 2' })).toBeVisible();

  // Reabrir a URL dá a mesma tela, já no HTML do servidor.
  await page.reload({ waitUntil: 'networkidle' });
  await expect(lista.getByRole('heading', { name: '2 imóveis' })).toBeVisible();
  await expect(cards(page)).toHaveCount(2);
  await conferirLegal(page);
  await conferirAxe(page);
  await capturar(page, info, 'lista-filtrada');
  expect(erros).toEqual([]);
});

test('sem resultado: aviso e limpar filtros', async ({ page, baseURL }, info) => {
  await abrirSemMapa(page, baseURL, '/?quartos=9&tipo=terreno');
  const lista = page.getByRole('region', { name: 'Imóveis' });
  await expect(lista.getByText('Nenhum imóvel com esses filtros')).toBeVisible();
  await expect(cards(page)).toHaveCount(0);
  await capturar(page, info, 'lista-vazia');
  await conferirAxe(page);
  await lista.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(cards(page)).toHaveCount(8);
  await expect(page).not.toHaveURL(/\?/);
});

test('ordena por preço e por área; a ordem fica na URL', async ({ page, baseURL }) => {
  await abrirSemMapa(page, baseURL, '/?ordem=preco_asc');
  await expect(cards(page).first()).toContainText('R$ 2.300/mês');
  await expect(cards(page).last()).toContainText('Vendido');
  await page.getByRole('button', { name: /^Filtros/ }).click();
  const painel = page.getByRole('dialog', { name: 'Filtros' });
  await painel.getByRole('combobox', { name: 'Ordenar' }).click();
  await page.getByRole('option', { name: 'Maior área' }).click();
  await painel.getByRole('button', { name: /^Ver / }).click();
  await expect(page).toHaveURL(/\?ordem=area_desc$/);
  await expect(cards(page).first()).toContainText('380 m²');
});

test('abrir um imóvel pela lista mantém os filtros; o card marcado fecha', async ({
  page,
  baseURL,
}) => {
  await abrirSemMapa(page, baseURL, '/?finalidade=venda');
  const card = cards(page).filter({ hasText: 'R$ 465.000' });
  await card.click();
  await expect(page).toHaveURL(
    /\/apartamento-de-2-dormitorios-perto-do-paco-municipal-MTA1\?finalidade=venda$/,
  );
  await expect(card).toHaveAttribute('aria-current', 'true');
  await expect(cards(page)).toHaveCount(5);
  await card.click();
  await expect(page).toHaveURL(/\/\?finalidade=venda$/);
  await expect(card).not.toHaveAttribute('aria-current', 'true');
});

test('endereço de imóvel que não existe dá a página 404', async ({ page, baseURL }) => {
  const resposta = await page.goto(enderecoDaVitrine(baseURL, '/casa-que-nao-existe-ZZ9'));
  expect(resposta?.status()).toBe(404);
  await expect(page.getByText('Página não encontrada')).toBeVisible();
});

test('500 imóveis: aplicar um filtro atualiza a lista em menos de 100 ms', async ({
  page,
  baseURL,
  isMobile,
}, info) => {
  const url = new URL(enderecoDaVitrine(baseURL));
  url.hostname = 'quinhentos-exemplo.localhost';
  await page.route('**/coverage.json', (rota) => rota.abort());
  await page.goto(url.href, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: '500 imóveis' })).toBeVisible();

  // Do toque até o quadro seguinte à mudança da lista, medido dentro da página.
  const medir = (rotulo: string) =>
    page.evaluate(async (nome) => {
      const lista = document.querySelector('.vt-lista')!;
      const botao = [...document.querySelectorAll('button')].find((b) => b.textContent === nome)!;
      const mudou = new Promise<void>((ok) => {
        new MutationObserver((_, observador) => {
          observador.disconnect();
          ok();
        }).observe(lista, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
      });
      const inicio = performance.now();
      botao.click();
      await mudou;
      await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok)));
      return performance.now() - inicio;
    }, rotulo);

  const tempos: number[] = [];
  for (const rotulo of ['Locação', 'Venda', 'Venda', 'Locação', 'Locação'])
    tempos.push(await medir(rotulo));
  const mediana = [...tempos].sort((a, b) => a - b)[2]!;
  info.annotations.push({
    type: 'filtro com 500 imóveis (ms)',
    description: tempos.map(Math.round).join(', '),
  });
  console.log(
    `filtro com 500 imóveis (${isMobile ? 'celular, CPU 4x' : 'desktop'}): ${tempos.map(Math.round).join(', ')} ms`,
  );
  // A meta de 100 ms é do notebook de referência: vale a mediana das cinco, porque a máquina é
  // dividida com outros processos. No celular (CPU 4x mais lenta) o tempo só fica registrado.
  if (!isMobile) expect(mediana).toBeLessThan(100);
  await expect(page).not.toHaveURL(/finalidade/);
});
