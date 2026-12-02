// O código das chamadas de server function fica fora do pacote inicial (orçamento da vitrine,
// PRD §9.7; apps/web/vite.rpc-sob-demanda.ts): baixa na primeira chamada feita no navegador.
import { expect, test } from '../fixtures';

const DAS_CHAMADAS = /\/assets\/serverFnFetcher-[^/]+\.js$/;

test('abrir a página não baixa o código das chamadas; a primeira chamada baixa e funciona', async ({
  page,
}) => {
  const baixados: string[] = [];
  page.on('request', (r) => {
    if (DAS_CHAMADAS.test(new URL(r.url()).pathname)) baixados.push(r.url());
  });

  await page.goto('/vitrine', { waitUntil: 'networkidle' });
  expect(baixados).toEqual([]);

  await page.goto('/entrar', { waitUntil: 'networkidle' });
  await expect(page.locator('main[data-pronto]')).toBeVisible();
  expect(baixados).toEqual([]);

  // A tela de destino busca a configuração por uma server function.
  const chamada = page.waitForResponse((r) => new URL(r.url()).pathname.startsWith('/_serverFn/'));
  await page.getByRole('link', { name: 'Esqueci a senha' }).click();
  expect((await chamada).status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1, name: 'Recuperar senha' })).toBeVisible();
  expect(baixados).toHaveLength(1);
});
