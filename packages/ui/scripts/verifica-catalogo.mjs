// Abre cada página do catálogo já construído (dist/catalogo/) num navegador real, roda o axe
// (WCAG 2.2 AA, com contraste), confere que nada é pedido a outro domínio e, com
// --capturas <pasta>, salva imagens em 1280 px e 375 px.
// Uso: pnpm catalog:check [--capturas <pasta>] [--filtro <trecho do id>]
/* global document, getComputedStyle */
import { AxeBuilder } from '@axe-core/playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { buildDir, serveCatalog } from './serve-catalogo.mjs';

const arg = (name) => {
  const index = process.argv.indexOf(name);
  return index > 0 ? process.argv[index + 1] : undefined;
};
const shotsDir = arg('--capturas') && resolve(arg('--capturas'));
const filter = arg('--filtro') ?? '';

const { origin, close } = await serveCatalog();
const ids = Object.keys(JSON.parse(readFileSync(join(buildDir, 'meta.json'), 'utf8')).stories)
  .filter((id) => id.includes(filter))
  .sort();

// Usa o Chromium do Playwright; se não estiver instalado, o Edge do sistema.
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'msedge' }));
const problems = [];
try {
  if (shotsDir) mkdirSync(shotsDir, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:')) {
      problems.push(`pedido externo: ${url}`);
    }
  });
  page.on('pageerror', (error) => problems.push(`erro de página: ${error.message}`));

  for (const id of ids) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${origin}/?story=${encodeURIComponent(id)}&mode=preview`);
    const file = id.normalize('NFD').replace(/\p{M}/gu, '');
    await page.waitForSelector('main.catalogo');
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400); // animações de entrada (toast, tooltip)
    const fontOk = await page.evaluate(() => document.fonts.check('300 16px "Plus Jakarta Sans"'));
    if (!fontOk) problems.push(`${id}: Plus Jakarta Sans não carregou`);

    // Páginas "... aberto" mostram um popup modal do Radix: o resto da página fica
    // aria-hidden e o foco, preso no popup. O axe não enxerga a prisão de foco e acusa
    // aria-hidden-focus; só nessas páginas a regra é desligada.
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .disableRules(id.endsWith('-aberto') ? ['aria-hidden-focus'] : [])
      .analyze();
    for (const v of violations) {
      problems.push(`${id}: axe ${v.id} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`);
    }

    // RNF-41: com prefers-reduced-motion não sobra transição nem animação com deslocamento.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const moving = await page.evaluate(() =>
      [...document.querySelectorAll('main.catalogo *, [class^="ui-"]')].flatMap((element) => {
        const style = getComputedStyle(element);
        const slow = style.transitionDuration.split(',').some((d) => parseFloat(d) > 0);
        const moves = style.animationName.includes('ui-move-');
        return slow || moves ? [element.className] : [];
      }),
    );
    if (moving.length > 0) problems.push(`${id}: movimento com reduced-motion (${moving})`);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    if (shotsDir) {
      await page.screenshot({ path: join(shotsDir, `${file}.png`), fullPage: true });
      await page.setViewportSize({ width: 375, height: 812 });
      await page.screenshot({ path: join(shotsDir, `${file}--375.png`), fullPage: true });
    }
    console.log(`ok ${id}`);
  }
} finally {
  await browser.close();
  close();
}

if (problems.length > 0) {
  console.error(`\n${problems.length} problema(s):\n${problems.join('\n')}`);
  process.exit(1);
}
console.log(`\n${ids.length} páginas do catálogo sem violações do axe e sem pedidos externos.`);
