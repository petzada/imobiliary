// E07-01: a estrutura da vitrine em 1440, 1024, 768 e 375 px, sem sobreposição e com o CRECI
// visível em todas (RF-02, RF-03, RF-06, RF-15).
import { expect, test } from '../fixtures';
import {
  abrirSemMapa,
  CABECALHO,
  capturar,
  conferirAxe,
  conferirLegal,
  LARGURAS,
  larguraDoProjeto,
  semSobreposicao,
} from './apoio';

for (const [largura, altura] of LARGURAS) {
  test(`${largura} px: painéis sem sobreposição, CRECI visível, regras legais e axe`, async ({
    page,
    baseURL,
    isMobile,
  }, info) => {
    test.skip(!larguraDoProjeto(largura, isMobile), 'largura do outro projeto');
    await page.setViewportSize({ width: largura, height: altura });
    const erros = await abrirSemMapa(page, baseURL);

    const cabecalho = page.locator('[data-legal="cabecalho"]');
    await expect(cabecalho.getByRole('heading', { level: 1, name: CABECALHO.nome })).toBeVisible();
    await expect(cabecalho.getByText(CABECALHO.creci)).toBeInViewport({ ratio: 1 });
    await expect(cabecalho.getByText('Exemplo', { exact: true })).toBeVisible();

    const lista = page.getByRole('region', { name: 'Imóveis' });
    await expect(lista.getByRole('heading', { name: '8 imóveis' })).toBeVisible();
    await expect(lista.locator('[data-legal="anuncio"]').first()).toBeInViewport();

    await semSobreposicao(
      {
        cabeçalho: cabecalho,
        lista,
        'aviso do mapa': page.getByRole('status').filter({ hasText: 'Mapa indisponível' }),
        'fontes do mapa': page.getByText('© OpenStreetMap'),
      },
      largura,
    );
    await conferirLegal(page);
    await conferirAxe(page);
    await capturar(page, info, `vitrine-${largura}`);
    expect(erros).toEqual([]);
  });
}

test('celular: a gaveta abre e fecha pela alça, sem depender do gesto', async ({
  page,
  baseURL,
  isMobile,
}, info) => {
  test.skip(!isMobile, 'só no celular');
  await abrirSemMapa(page, baseURL);
  const lista = page.getByRole('region', { name: 'Imóveis' });
  // Recolhida: carrossel, com os cards lado a lado.
  const cards = lista.locator('[data-legal="anuncio"]');
  const [primeiro, segundo] = [await cards.nth(0).boundingBox(), await cards.nth(1).boundingBox()];
  expect(segundo!.x).toBeGreaterThan(primeiro!.x + primeiro!.width - 1);

  await lista.getByRole('button', { name: 'Ampliar painel' }).click();
  await expect(lista).toHaveAttribute('data-snap', 'half');
  // Aberta: lista, um card embaixo do outro.
  await expect
    .poll(async () => (await cards.nth(1).boundingBox())!.y - (await cards.nth(0).boundingBox())!.y)
    .toBeGreaterThan(40);
  await capturar(page, info, 'gaveta-aberta');
});
