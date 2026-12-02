// "Publicar duas versões seguidas sem erro no cliente": o Worker de tiles no ar (`wrangler dev`)
// e um cliente que continua com o manifesto antigo enquanto a versão nova entra.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { CoverageManifest } from '@imobiliary/shared/contracts';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { buildPmtiles } from '../../apps/tiles/test/fixture';
import { openLocalStore, type MapStore } from './armazenamento';
import { publish, rollback, type MapPackage } from './publicar';

vi.setConfig({ testTimeout: 90_000, hookTimeout: 180_000 });

const app = resolve(import.meta.dirname, '../../apps/tiles');
const CODE = '3547809';
const TILE = { z: 14, x: 6074, y: 9300 };

let dir: string;
let store: MapStore;
let server: ChildProcess;
let base: string;
let log = '';

async function build(content: string): Promise<MapPackage> {
  const file = async (kind: string) => {
    const path = join(dir, `${kind}-${content}.pmtiles`);
    await writeFile(path, buildPmtiles([{ ...TILE, data: Buffer.from(`${kind} ${content}`) }]));
    return path;
  };
  return {
    codigoIbge: CODE,
    nome: 'Santo André',
    uf: 'SP',
    bbox: [-46.6, -23.8, -46.4, -23.6],
    mes: '2026-12',
    arquivos: {
      base: await file('base'),
      predios: await file('predios'),
      dem: await file('dem'),
      arvores: null,
    },
    atribuicoes: ['© OpenStreetMap contributors (ODbL)'],
  };
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'mapa-cliente-'));
  const persist = join(dir, 'r2');
  store = await openLocalStore(persist);
  await publish(store, [await build('um')]);
  server = spawn(
    process.execPath,
    ['scripts/dev.mjs', '--persist-to', persist, '--port', '0', '--inspector-port', '0'],
    { cwd: app, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' },
  );
  server.stdout?.on('data', (chunk: Buffer) => (log += chunk.toString()));
  server.stderr?.on('data', (chunk: Buffer) => (log += chunk.toString()));
  const deadline = Date.now() + 120_000;
  let ready: RegExpExecArray | null;
  while (!(ready = /Ready on .*?(http:\/\/127\.0\.0\.1:\d+)/.exec(log))) {
    if (Date.now() > deadline || server.exitCode !== null) {
      throw new Error(`wrangler dev não subiu\n${log}`);
    }
    await sleep(100);
  }
  base = ready[1]!;
});

afterAll(async () => {
  if (server?.pid) {
    // No Windows o wrangler deixa filhos: encerra a árvore inteira.
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', `${server.pid}`, '/T', '/F']);
    else process.kill(-server.pid, 'SIGKILL');
  }
  await store?.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
});

const manifest = async () => {
  const response = await fetch(`${base}/coverage.json`);
  expect(response.status).toBe(200);
  return CoverageManifest.parse(await response.json());
};

/** Como o mapa: lê o tile de cada arquivo que o manifesto cita. */
async function tiles(seen: CoverageManifest) {
  const { base: roads, predios, dem } = seen.municipios[0]!.arquivos;
  return Promise.all(
    [roads, predios, dem].map(async (file) => {
      const name = file.replace(/\.pmtiles$/, '');
      const response = await fetch(`${base}/${name}/${TILE.z}/${TILE.x}/${TILE.y}`);
      expect(response.status, file).toBe(200);
      return response.text();
    }),
  );
}

it('quem navega não vê erro durante duas publicações e um rollback', async () => {
  const before = await manifest();
  expect(await tiles(before)).toEqual(['base um', 'predios um', 'dem um']);

  await publish(store, [await build('dois')]);
  // O cliente que já estava aberto segue no manifesto antigo; um novo lê o que o edge tiver.
  expect(await tiles(before)).toEqual(['base um', 'predios um', 'dem um']);
  await tiles(await manifest());

  const published = CoverageManifest.parse(JSON.parse((await store.read('coverage.json'))!.text));
  expect(published.municipios[0]!.versao).toBe('2026-12-r2');
  expect(await tiles(published)).toEqual(['base dois', 'predios dois', 'dem dois']);

  await rollback(store);
  expect(await tiles(published)).toEqual(['base dois', 'predios dois', 'dem dois']);
  await tiles(await manifest());
});
