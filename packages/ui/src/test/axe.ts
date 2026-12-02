import axe from 'axe-core';

/**
 * Violações do axe (WCAG 2.2 AA) no documento inteiro, incluindo portais.
 * O jsdom não calcula cor: o contraste é conferido nos tokens (tokens.test.ts)
 * e no navegador real (`pnpm catalog:check`).
 */
export async function axeViolations(): Promise<string[]> {
  const results = await axe.run(document.body, {
    runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
    rules: { 'color-contrast': { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`);
}
