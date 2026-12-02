// Ponta a ponta (E20-01) e teste visual (E20-02). Épico novo só cria arquivos:
// `e2e/<exx>/*.spec.ts` roda em desktop e celular; `visual/**/*.spec.ts`, com WebGL por software.
import { defineConfig, devices } from '@playwright/test';
import type { Opcoes } from './e2e/fixtures';
import { PERFIS } from './lab/lib.mjs';

const baseURL = process.env.E2E_BASE_URL;
if (!baseURL) throw new Error('E2E_BASE_URL ausente: rode `pnpm e2e` na raiz.');

// Os mesmos aparelhos substitutos do laboratório (docs/revisoes/laboratorio).
const { notebook, android } = PERFIS;

export default defineConfig<Opcoes>({
  testDir: '.',
  outputDir: 'resultados/playwright',
  snapshotPathTemplate: '{testDir}/{testFileDir}/__capturas__/{testFileName}/{arg}{ext}',
  forbidOnly: true,
  retries: 0,
  workers: 2,
  fullyParallel: true,
  // A CPU 4x mais lenta e a máquina dividida pedem folga.
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [
    ['list'],
    ['html', { outputFolder: 'resultados/playwright-relatorio', open: 'never' }],
  ],
  use: {
    baseURL,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // E20-01 acrescenta aqui os projetos Firefox e WebKit (RNF-70).
  projects: [
    {
      name: 'desktop',
      testMatch: 'e2e/**/*.spec.ts',
      use: { ...devices['Desktop Chrome'], ...notebook.contexto },
    },
    {
      name: 'celular',
      testMatch: 'e2e/**/*.spec.ts',
      use: { ...devices['Pixel 7'], ...android.contexto, cpu: android.cpu },
    },
    {
      name: 'visual',
      testMatch: 'visual/**/*.spec.ts',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
      },
      expect: { toHaveScreenshot: { animations: 'disabled', maxDiffPixelRatio: 0.01 } },
    },
  ],
});
