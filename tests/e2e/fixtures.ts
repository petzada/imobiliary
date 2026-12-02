// Os specs importam `test` e `expect` daqui: é o que aplica a CPU mais lenta do projeto celular.
import { test as base } from '@playwright/test';

export interface Opcoes {
  /** Fator de redução da CPU (só Chromium). */
  cpu: number;
}

export const test = base.extend<Opcoes>({
  cpu: [1, { option: true }],
  page: async ({ page, context, cpu, browserName }, use) => {
    if (cpu > 1 && browserName === 'chromium') {
      const sessao = await context.newCDPSession(page);
      await sessao.send('Emulation.setCPUThrottlingRate', { rate: cpu });
    }
    await use(page);
  },
});

export { expect } from '@playwright/test';
