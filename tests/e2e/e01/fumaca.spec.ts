// Fumaça do esqueleto (E01-02): cada rota abre no navegador sem erro de script nem arquivo
// faltando. O épico que der conteúdo a uma rota troca a linha dela pelo seu próprio spec.
import { expect, test } from '../fixtures';

const ROTAS = [
  ['/', 'site'],
  ['/vitrine', 'vitrine'],
  ['/painel', 'painel'],
  ['/entrar', 'painel/entrar'],
  ['/cadastro', 'painel/cadastro'],
  ['/onboarding', 'painel/onboarding'],
  ['/perfil', 'painel/perfil'],
  ['/imoveis', 'painel/imoveis'],
  ['/leads', 'painel/leads'],
  ['/visitas', 'painel/visitas'],
  ['/equipe', 'painel/equipe'],
  ['/importar', 'painel/importar'],
  ['/plano', 'painel/plano'],
  ['/dominio', 'painel/dominio'],
  ['/admin', 'admin'],
] as const;

for (const [caminho, id] of ROTAS) {
  test(`${caminho} abre sem erros`, async ({ page }) => {
    const erros: string[] = [];
    page.on('pageerror', (erro) => erros.push(erro.message));
    page.on('response', (r) => {
      if (r.url().includes('/assets/') && r.status() >= 400) erros.push(`${r.status()} ${r.url()}`);
    });
    const resposta = await page.goto(caminho, { waitUntil: 'networkidle' });
    expect(resposta?.status()).toBe(200);
    await expect(page.locator(`main[data-ok="${id}"]`)).toBeVisible();
    expect(erros).toEqual([]);
  });
}

test('/api/health responde', async ({ request }) => {
  const resposta = await request.get('/api/health');
  expect(await resposta.json()).toEqual({ ok: true });
});

// Prova que o app local alcança o banco temporário pelo Hyperdrive, com o papel da aplicação:
// sem banco, um subdomínio sem organização responderia 503.
test('subdomínio sem organização consulta o banco e dá 404', async ({ page, baseURL }) => {
  const endereco = new URL(baseURL!);
  endereco.hostname = 'sem-organizacao.localhost';
  const resposta = await page.goto(endereco.href);
  expect(resposta?.status()).toBe(404);
});

test('endereço sem rota mostra o 404 do produto', async ({ page }) => {
  const resposta = await page.goto('/nao-existe');
  expect(resposta?.status()).toBe(404);
  await expect(page.getByText('Página não encontrada')).toBeVisible();
});
