// Mede os quadros do BottomSheet durante o arrasto e o encaixe (E03-03), no catálogo construído.
// Simula um Android intermediário: tela de 375 px, toque e CPU 4x mais lenta (CDP).
// Uso: pnpm catalog:build && node scripts/mede-bottomsheet.mjs
// Falha se a média ficar abaixo de 58 qps ou se mais de 5% dos quadros passarem de 20 ms.
/* global window, document, requestAnimationFrame */
import { chromium } from 'playwright';
import { serveCatalog } from './serve-catalogo.mjs';

const CPU_SLOWDOWN = 4;
const { origin, close } = await serveCatalog();
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'msedge' }));
let ok;
try {
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto(
    `${origin}/?story=${encodeURIComponent('superfícies--bottom-sheet')}&mode=preview`,
  );
  const handle = page.getByRole('button', { name: 'Ampliar painel' });
  await handle.waitFor();
  await page.evaluate(() => document.fonts.ready);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });

  const box = await handle.boundingBox();
  const x = box.x + box.width / 2;
  const startY = box.y + box.height / 2;
  const touch = (type, y) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    });

  await page.evaluate(() => {
    window.__frames = [];
    window.__offsets = [];
    const sheet = document.querySelector('.ui-sheet');
    let last = performance.now();
    const tick = (now) => {
      // Lê só o estilo em linha (sem recalcular layout) para provar que o painel andou.
      const offset = /,\s*(-?[\d.]+)px/.exec(sheet.style.transform)?.[1];
      if (offset) window.__offsets.push(Number(offset));
      window.__frames.push(now - last);
      last = now;
      window.__raf = requestAnimationFrame(tick);
    };
    window.__raf = requestAnimationFrame(tick);
  });

  // Sobe até 95%, desce até 25% e solta no meio: o encaixe anima sozinho.
  await touch('touchStart', startY);
  const path = [
    ...Array.from({ length: 45 }, (_, i) => startY - (i + 1) * 6),
    ...Array.from({ length: 70 }, (_, i) => startY - 270 + (i + 1) * 7),
    ...Array.from({ length: 30 }, (_, i) => startY + 220 - (i + 1) * 5),
  ];
  for (const y of path) {
    await touch('touchMove', y);
    await page.waitForTimeout(8);
  }
  await touch('touchEnd');
  await page.waitForTimeout(500);

  const frames = await page.evaluate(() => {
    window.cancelAnimationFrame(window.__raf);
    return window.__frames.slice(1);
  });
  const total = frames.reduce((sum, delta) => sum + delta, 0);
  const fps = (frames.length / total) * 1000;
  const slow = frames.filter((delta) => delta > 20).length;
  const sorted = [...frames].sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)];
  const snap = await page.locator('.ui-sheet').getAttribute('data-snap');
  const offsets = await page.evaluate(() => window.__offsets);
  const travel = Math.max(...offsets) - Math.min(...offsets);
  if (!(travel > 300)) throw new Error(`O painel não acompanhou o arrasto (${travel} px).`);
  console.log(
    `BottomSheet com CPU ${CPU_SLOWDOWN}x mais lenta: ${fps.toFixed(1)} qps em ${frames.length} quadros, ` +
      `p95 ${p95.toFixed(1)} ms, ${slow} quadro(s) acima de 20 ms, pior ${sorted.at(-1).toFixed(1)} ms; ` +
      `o painel percorreu ${Math.round(travel)} px e parou em "${snap}".`,
  );
  ok = fps >= 58 && slow / frames.length <= 0.05;
} finally {
  await browser.close();
  close();
}
if (!ok) {
  console.error('Abaixo de 60 qps: investigue antes de entregar.');
  process.exit(1);
}
