// Entrada e guarda do painel (E09) no app construído, em desktop e celular. Os fluxos com conta
// estão em apps/web/test (`test:e2e`).
import { expect, test } from '../fixtures';

for (const [caminho, titulo] of [
  ['/entrar', 'Entrar'],
  ['/cadastro', 'Criar conta'],
] as const) {
  test(`${caminho} abre sem erros`, async ({ page }) => {
    const erros: string[] = [];
    page.on('pageerror', (erro) => erros.push(erro.message));
    const resposta = await page.goto(caminho, { waitUntil: 'networkidle' });
    expect(resposta?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible();
    expect(erros).toEqual([]);
  });
}

for (const caminho of ['/painel', '/imoveis', '/admin']) {
  test(`${caminho} sem sessão leva à entrada`, async ({ page }) => {
    await page.goto(caminho);
    await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
    expect(new URL(page.url()).searchParams.get('redirecionar')).toBe(caminho);
  });
}
