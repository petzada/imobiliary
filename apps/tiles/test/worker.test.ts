// Ponta a ponta com os mesmos comandos do README: `dev` (wrangler dev) e `r2:put`,
// numa pasta de persistência temporária.
import { execFile, execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { PMTiles, TileType } from 'pmtiles';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildPmtiles } from './fixture';

// Os testes sobem processos do wrangler: folga para máquina carregada.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });
const BOOT_TIMEOUT = 120_000;

const app = join(import.meta.dirname, '..');
const IMMUTABLE = 'public, max-age=31536000, immutable';
const VECTOR = 'teste.2026-12';
const mvt = Buffer.from('rua das flores '.repeat(200));
const webp = Buffer.from('RIFF....WEBPrelevo');
const archive = buildPmtiles([
  { z: 14, x: 6074, y: 9291, data: mvt },
  { z: 14, x: 6075, y: 9291, data: Buffer.from('outro tile') },
]);
const coverage = { municipios: [{ ibge: '3547809', versao: '2026-12' }] };

let dir: string;
let base: string;
let server: ChildProcess;
let log = '';

const publish = (...args: string[]) =>
  promisify(execFile)(process.execPath, ['scripts/r2-put.mjs', ...args, '--persist-to', dir], {
    cwd: app,
  });

async function file(name: string, content: Buffer | string) {
  const path = join(dir, name);
  await writeFile(path, content);
  return path;
}

const get = (path: string, headers: Record<string, string> = {}, method = 'GET') =>
  fetch(base + path, { method, headers });

/** Duas requisições iguais; a segunda espera o `waitUntil` terminar de gravar no cache. */
async function twice(path: string, headers: Record<string, string> = {}) {
  const first = await get(path, headers);
  const firstBody = Buffer.from(await first.arrayBuffer());
  return vi.waitFor(
    async () => {
      const second = await get(path, headers);
      const secondBody = Buffer.from(await second.arrayBuffer());
      expect(second.headers.get('x-cache')).toBe('HIT');
      return { first, firstBody, second, secondBody };
    },
    { timeout: 20_000, interval: 250 },
  );
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tiles-'));
  server = spawn(
    process.execPath,
    ['scripts/dev.mjs', '--persist-to', dir, '--port', '0', '--inspector-port', '0'],
    { cwd: app, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' },
  );
  server.stdout?.on('data', (chunk: Buffer) => (log += chunk.toString()));
  server.stderr?.on('data', (chunk: Buffer) => (log += chunk.toString()));
  // O wrangler escolhe a porta e a anuncia: outra worktree não tem como tomá-la.
  const deadline = Date.now() + BOOT_TIMEOUT;
  let ready: RegExpExecArray | null;
  while (!(ready = /Ready on .*?(http:\/\/127\.0\.0\.1:\d+)/.exec(log))) {
    if (Date.now() > deadline || server.exitCode !== null)
      throw new Error(`wrangler dev não subiu\n${log}`);
    await sleep(100);
  }
  base = ready[1]!;
  // Publica com o servidor já no ar, como no dia a dia.
  await publish(
    await file('coverage.json', JSON.stringify(coverage)),
    await file(`${VECTOR}.pmtiles`, archive),
    await file(
      'relevo.v0.pmtiles',
      buildPmtiles([{ z: 8, x: 94, y: 145, data: webp }], TileType.Webp),
    ),
    await file('brasil-base.pmtiles', archive),
  );
}, BOOT_TIMEOUT + 60_000);

afterAll(async () => {
  if (server?.pid && server.exitCode === null) {
    const exited = new Promise((done) => server.once('exit', done));
    // O wrangler abre processos filhos (workerd): encerra a árvore inteira.
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      process.kill(-server.pid, 'SIGKILL');
    }
    await exited;
  }
  await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
});

describe('tiles', () => {
  it('serve o tile imutável, comprimido, com CORS, e acerta o cache na segunda vez', async () => {
    const r = await twice(`/${VECTOR}/14/6074/9291.mvt`);
    for (const [response, body, cache] of [
      [r.first, r.firstBody, 'MISS'],
      [r.second, r.secondBody, 'HIT'],
    ] as const) {
      expect(response.status).toBe(200);
      expect(response.headers.get('x-cache')).toBe(cache);
      expect(response.headers.get('cache-control')).toBe(IMMUTABLE);
      expect(response.headers.get('content-type')).toBe('application/x-protobuf');
      expect(response.headers.get('content-encoding')).toBe('gzip');
      expect(response.headers.get('access-control-allow-origin')).toBe('*');
      expect(response.headers.has('access-control-allow-credentials')).toBe(false);
      // O fetch descomprime: se o corpo saísse comprimido duas vezes, não bateria.
      expect(body.equals(mvt)).toBe(true);
    }
    // Marca posta pela própria Cache API.
    expect(r.second.headers.get('cf-cache-status')).toBe('HIT');
  });

  it('responde 304, HEAD, 204 sem dado e 400 em pedido impossível', async () => {
    const path = `/${VECTOR}/14/6074/9291`;
    const etag = (await get(path)).headers.get('etag')!;
    expect((await get(path, { 'if-none-match': etag })).status).toBe(304);
    const head = await get(path, {}, 'HEAD');
    expect([head.status, (await head.arrayBuffer()).byteLength]).toEqual([200, 0]);
    const { second: empty } = await twice(`/${VECTOR}/14/0/0`);
    expect([empty.status, empty.headers.get('cache-control')]).toEqual([204, IMMUTABLE]);
    expect(empty.headers.get('x-cache')).toBe('HIT');
    expect((await get(`/${VECTOR}/14/6074/9291.png`)).status).toBe(400);
    expect((await get(`/${VECTOR}/1/5/0`)).status).toBe(400);
  });

  it('serve relevo WebP sem recomprimir', async () => {
    const response = await get('/relevo.v0/8/94/145.webp');
    expect(response.headers.get('content-type')).toBe('image/webp');
    expect(response.headers.has('content-encoding')).toBe(false);
    expect(Buffer.from(await response.arrayBuffer()).equals(webp)).toBe(true);
  });

  it('monta o TileJSON', async () => {
    const r = await twice(`/${VECTOR}.json`);
    expect(r.second.headers.get('x-cache')).toBe('HIT');
    expect(r.second.headers.get('cache-control')).toBe(IMMUTABLE);
    expect(r.second.headers.get('access-control-allow-origin')).toBe('*');
    expect(JSON.parse(r.secondBody.toString())).toMatchObject({
      tilejson: '3.0.0',
      tiles: [`${base}/${VECTOR}/{z}/{x}/{y}.mvt`],
      minzoom: 14,
      maxzoom: 14,
      bounds: [-46.6, -23.8, -46.3, -23.6],
      vector_layers: [{ id: 'roads' }],
    });
  });
});

describe('arquivo cru (HTTP range)', () => {
  const path = `/${VECTOR}.pmtiles`;

  it('responde 206 e guarda o trecho no cache', async () => {
    const r = await twice(path, { range: 'bytes=0-6' });
    for (const response of [r.first, r.second]) {
      expect(response.status).toBe(206);
      expect(response.headers.get('content-range')).toBe(`bytes 0-6/${archive.length}`);
      expect(response.headers.get('cache-control')).toBe(IMMUTABLE);
      expect(response.headers.get('access-control-allow-origin')).toBe('*');
      expect(response.headers.get('access-control-expose-headers')).toContain('etag');
      expect(response.headers.has('content-encoding')).toBe(false);
    }
    expect(r.second.headers.get('x-cache')).toBe('HIT');
    expect(r.secondBody.toString()).toBe('PMTiles');
  });

  it('atende sufixo, intervalo impossível e arquivo inteiro', async () => {
    const tail = await get(path, { range: 'bytes=-4' });
    expect(Buffer.from(await tail.arrayBuffer()).equals(archive.subarray(-4))).toBe(true);
    const beyond = await get(path, { range: `bytes=${archive.length}-` });
    expect(beyond.status).toBe(416);
    expect(beyond.headers.get('content-range')).toBe(`bytes */${archive.length}`);
    const whole = await get(path);
    expect(whole.status).toBe(200);
    expect(Buffer.from(await whole.arrayBuffer()).equals(archive)).toBe(true);
  });

  it('funciona com o cliente pmtiles (protocolo pmtiles://)', async () => {
    const tile = await new PMTiles(base + path).getZxy(14, 6074, 9291);
    expect(Buffer.from(tile!.data).equals(mvt)).toBe(true);
  });
});

describe('manifesto, nomes e erros', () => {
  it('serve o coverage.json com cache curto', async () => {
    const r = await twice('/coverage.json');
    expect(r.second.headers.get('x-cache')).toBe('HIT');
    expect(r.second.headers.get('cache-control')).toBe('public, max-age=60');
    expect(r.second.headers.get('access-control-allow-origin')).toBe('*');
    expect(JSON.parse(r.secondBody.toString())).toEqual(coverage);
  });

  it('não marca como imutável o arquivo sem versão no nome', async () => {
    const response = await get('/brasil-base/14/6074/9291');
    expect(response.headers.get('cache-control')).toBe('public, max-age=300');
  });

  it('não cacheia o 404: o arquivo aparece assim que é publicado', async () => {
    const missing = await get('/novo.v1/14/6074/9291');
    expect(missing.status).toBe(404);
    expect(missing.headers.get('cache-control')).toBe('no-store');
    expect(missing.headers.get('access-control-allow-origin')).toBe('*');
    await publish(await file('novo.v1.pmtiles', archive));
    expect((await get('/novo.v1/14/6074/9291')).status).toBe(200);
  });

  it('responde ao preflight e recusa escrita', async () => {
    const preflight = await get('/coverage.json', {}, 'OPTIONS');
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe('*');
    expect(preflight.headers.get('access-control-allow-headers')).toBe('*');
    expect((await get('/coverage.json', {}, 'PUT')).status).toBe(405);
  });

  it('não deixa sobrescrever uma versão publicada', async () => {
    const path = await file(`${VECTOR}.pmtiles`, archive);
    await expect(publish(path)).rejects.toMatchObject({
      stderr: expect.stringContaining('imutável') as string,
    });
    await expect(publish(path, '--substituir')).resolves.toBeDefined();
  });

  it('não deixa erro no log do servidor (gravação no cache inclusa)', () => {
    expect(log).not.toMatch(/error/i);
  });
});
