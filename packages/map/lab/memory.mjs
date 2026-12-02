// "Montar/desmontar 20× sem crescer memória" (E05-02, §9.9 regra 11), no Chromium com GPU.
// Fala CDP direto, sem o Playwright dirigir a página: com o domínio Network ligado, o DevTools
// guarda no renderizador o corpo de cada resposta e a medição cresce por causa dele.
// Uso (com o Worker de tiles e o `serve.mjs` no ar):
//   node packages/map/lab/memory.mjs [--url http://127.0.0.1:8797/] [--cycles 20]
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://127.0.0.1:8797/' },
    cycles: { type: 'string', default: '20' },
  },
});
const { chromium } = createRequire(import.meta.url)('playwright');
const profile = mkdtempSync(path.join(os.tmpdir(), 'mapa-memoria-'));
const browser = spawn(chromium.executablePath(), [
  '--remote-debugging-port=0',
  `--user-data-dir=${profile}`,
  '--no-first-run',
  '--window-size=1536,950',
  '--ignore-gpu-blocklist',
  '--enable-gpu',
  '--use-angle=d3d11',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  'about:blank',
]);
const endpoint = await new Promise((resolve, reject) => {
  browser.on('exit', () => reject(new Error('O navegador fechou antes de abrir o DevTools')));
  browser.stderr.on('data', (data) => {
    const found = /DevTools listening on (ws:\S+)/.exec(String(data));
    if (found) resolve(found[1]);
  });
});

const socket = new WebSocket(endpoint);
await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
const pending = new Map();
let sequence = 0;
socket.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data);
  const call = pending.get(message.id);
  if (!call) return;
  pending.delete(message.id);
  if (message.error) call.reject(new Error(message.error.message));
  else call.resolve(message.result);
});
const send = (method, params = {}, sessionId) =>
  new Promise((resolve, reject) => {
    pending.set(++sequence, { resolve, reject });
    socket.send(JSON.stringify({ id: sequence, method, params, sessionId }));
  });

/** Memória privada do maior processo de renderização e do processo de GPU, em MB (Windows). */
async function processMemory() {
  if (process.platform !== 'win32') return {};
  const { processInfo } = await send('SystemInfo.getProcessInfo');
  const largest = (type) => {
    const ids = processInfo.filter((p) => p.type === type).map((p) => p.id);
    if (!ids.length) return null;
    const output = execFileSync('powershell.exe', [
      '-NoProfile',
      '-Command',
      `(Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue | Measure-Object PrivateMemorySize64 -Maximum).Maximum`,
    ]);
    return Math.round(Number(output.toString().trim()) / 1e6);
  };
  return { abaMb: largest('renderer'), gpuMb: largest('GPU') };
}

try {
  const { targetInfos } = await send('Target.getTargets');
  const { targetId } = targetInfos.find((target) => target.type === 'page');
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send(
      'Runtime.evaluate',
      { expression, awaitPromise: true, returnByValue: true },
      sessionId,
    );
    if (exceptionDetails) throw new Error(exceptionDetails.text);
    return result.value;
  };
  await send('Page.navigate', { url: values.url }, sessionId);
  const ready = `new Promise((ok) => { const check = () => window.__mapReady ? ok() : setTimeout(check, 100); check(); })`;
  await wait(1000);
  await evaluate(ready);

  async function sample(cycle) {
    for (let i = 0; i < 3; i++) await send('HeapProfiler.collectGarbage', {}, sessionId);
    await wait(1000);
    const { usedSize } = await send('Runtime.getHeapUsage', {}, sessionId);
    const dom = await send('Memory.getDOMCounters', {}, sessionId);
    return {
      ciclo: cycle,
      heapMb: Math.round(usedSize / 1e5) / 10,
      nos: dom.nodes,
      ouvintes: dom.jsEventListeners,
      canvas: await evaluate(`document.querySelectorAll('canvas').length`),
      ...(await processMemory()),
    };
  }

  const rows = [await sample(0)];
  for (let cycle = 1; cycle <= Number(values.cycles); cycle++) {
    await evaluate('window.__lab.remount()');
    if (cycle % 5 === 0 || cycle === 1) rows.push(await sample(cycle));
  }
  console.table(rows);
} finally {
  socket.close();
  browser.kill();
  await wait(1000);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
