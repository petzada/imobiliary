// E04-06: publicação, rollback e limpeza sobre o R2 local de verdade, numa pasta temporária.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { isVersioned } from '../../apps/tiles/src/names';
import { openLocalStore, type MapStore } from './armazenamento';
import { expired, filesOf, MANIFEST_KEY, parseManifest, versionCandidates } from './manifesto';
import { cleanup, publish, readHistory, rollback, type MapPackage } from './publicar';

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

const CODE = '3547809';
const OTHER = '3548807';
const DAY = 86_400_000;
const at = (day: number) => new Date(Date.UTC(2026, 11, 1) + day * DAY);

let dir: string;
let store: MapStore;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'mapa-'));
  store = await openLocalStore(join(dir, 'r2'));
});
afterAll(async () => {
  await store?.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
});

/** Quatro PMTiles de mentira (só o cabeçalho importa aqui) com o conteúdo `build`. */
async function build(code: string, content: string, nome = 'Santo André'): Promise<MapPackage> {
  const file = async (kind: string) => {
    const path = join(dir, `${code}-${kind}-${content}.pmtiles`);
    await writeFile(path, `PMTiles ${code} ${kind} ${content}`);
    return path;
  };
  return {
    codigoIbge: code,
    nome,
    uf: 'SP',
    bbox: [-46.6, -23.8, -46.4, -23.6],
    mes: '2026-12',
    arquivos: {
      base: await file('base'),
      predios: await file('predios'),
      dem: await file('dem'),
      arvores: await file('arvores'),
    },
    atribuicoes: [`© OpenStreetMap contributors (${content})`],
  };
}

const live = async () => parseManifest((await store.read(MANIFEST_KEY))!.text);
const body = async (key: string) => (await store.read(key))?.text;

describe('publicação versionada', () => {
  it('adota o manifesto anterior e publica duas versões sem tirar nada do ar', async () => {
    // O que já estava no ar, posto por fora (como o `r2:put` do E04-00).
    const legacy = {
      geradoEm: at(0).toISOString(),
      atribuicoes: ['© OpenMapTiles'],
      base: null,
      municipios: [
        {
          codigoIbge: CODE,
          nome: 'Santo André',
          uf: 'SP',
          versao: '2026-12-m0',
          bbox: [-46.6, -23.8, -46.4, -23.6] as [number, number, number, number],
          arquivos: {
            base: `${CODE}-base.2026-12-m0.pmtiles`,
            predios: `${CODE}-predios.2026-12-m0.pmtiles`,
            dem: `${CODE}-dem.2026-12-m0.pmtiles`,
            arvores: null,
          },
        },
      ],
    };
    for (const key of filesOf(legacy)) await store.write(key, 'PMTiles m0');
    await store.write(MANIFEST_KEY, JSON.stringify(legacy));

    const first = await publish(store, [await build(CODE, 'um')], { label: 'v0', now: at(1) });
    const one = await live();
    expect(first.publicados).toEqual([{ codigoIbge: CODE, versao: '2026-12-v0' }]);
    expect(one.atribuicoes).toEqual(['© OpenStreetMap contributors (um)']);

    const second = await publish(
      store,
      [await build(CODE, 'dois'), await build(OTHER, 'um', 'São Caetano do Sul')],
      { label: 'v0', now: at(2) },
    );
    const two = await live();
    expect(second.publicados).toEqual([
      { codigoIbge: CODE, versao: '2026-12-v0-r2' },
      { codigoIbge: OTHER, versao: '2026-12-v0' },
    ]);
    // Quem ainda tem o manifesto anterior continua achando todos os arquivos dele, intactos.
    for (const manifest of [legacy, one, two]) {
      for (const key of filesOf(manifest)) {
        expect(isVersioned(key.replace(/\.pmtiles$/, '')), key).toBe(true);
        expect(await store.head(key), key).not.toBeNull();
      }
    }
    expect(await body(one.municipios[0]!.arquivos.base)).toBe(`PMTiles ${CODE} base um`);
    expect(await readHistory(store)).toHaveLength(3);
  });

  it('repetir o mesmo conteúdo não cria versão; município de fora do pedido fica', async () => {
    const before = (await store.read(MANIFEST_KEY))!.text;
    const again = await publish(store, [await build(CODE, 'dois')], { label: 'v0', now: at(3) });
    expect(again.id).toBeNull();
    expect((await store.read(MANIFEST_KEY))!.text).toBe(before);
    expect((await live()).municipios.map((town) => town.codigoIbge)).toEqual([CODE, OTHER]);
  });

  it('se um arquivo é inválido, o manifesto no ar não muda', async () => {
    const before = (await store.read(MANIFEST_KEY))!.text;
    const broken = await build(CODE, 'tres');
    await writeFile(broken.arquivos.dem, 'outra coisa');
    await expect(publish(store, [broken], { now: at(3) })).rejects.toThrow('Não é um arquivo');
    expect((await store.read(MANIFEST_KEY))!.text).toBe(before);
  });

  it('duas trocas do manifesto não se atropelam', async () => {
    const read = (await store.read(MANIFEST_KEY))!;
    expect(await store.write(MANIFEST_KEY, read.text, { etag: 'outro' })).toBe(false);
    expect(await store.write(MANIFEST_KEY, read.text, { etag: null })).toBe(false);
    expect(await store.write(MANIFEST_KEY, read.text, { etag: read.etag })).toBe(true);
  });

  it('rollback volta uma publicação de cada vez, até o que havia antes', async () => {
    const back = await rollback(store, { now: at(4) });
    expect(back.publicados).toEqual([{ codigoIbge: CODE, versao: '2026-12-v0' }]);
    expect((await live()).municipios).toHaveLength(1);
    const further = await rollback(store, { now: at(5) });
    expect(further.publicados).toEqual([{ codigoIbge: CODE, versao: '2026-12-m0' }]);
    await expect(rollback(store, { now: at(6) })).rejects.toThrow('Não há publicação anterior');

    // E dá para escolher: a publicação com os dois municípios volta.
    const two = (await readHistory(store)).filter((entry) => entry.acao === 'publicacao').at(-1)!;
    await rollback(store, { to: two.id, now: at(6) });
    expect((await live()).municipios.map((town) => town.versao)).toEqual([
      '2026-12-v0-r2',
      '2026-12-v0',
    ]);
  });

  it('só apaga o que saiu do ar há mais de 30 dias', async () => {
    await store.write('brasil-base.pmtiles', 'PMTiles base');
    expect(await cleanup(store, { now: at(30), dryRun: true })).toEqual([]);

    const keys = await cleanup(store, { now: at(80) });

    const removed = keys.filter((key) => key.endsWith('.pmtiles')).sort();
    expect(removed).toEqual(
      [
        ...['base', 'dem', 'predios'].map((kind) => `${CODE}-${kind}.2026-12-m0.pmtiles`),
        ...['arvores', 'base', 'dem', 'predios'].map(
          (kind) => `${CODE}-${kind}.2026-12-v0.pmtiles`,
        ),
      ].sort(),
    );
    for (const key of filesOf(await live())) expect(await store.head(key)).not.toBeNull();
    expect(await store.head('brasil-base.pmtiles')).not.toBeNull();
    await expect(rollback(store, { now: at(80) })).rejects.toThrow();
  });
});

describe('regras', () => {
  it('versões tentadas em ordem e rótulo restrito', () => {
    const names = versionCandidates('2026-12', 'v0');
    expect([names.next().value, names.next().value]).toEqual(['2026-12-v0', '2026-12-v0-r2']);
    expect(() => versionCandidates('2026-12', 'V 0').next()).toThrow('rótulo');
  });

  it('arquivo nunca citado só vence 30 dias depois do envio', () => {
    const orphan = { key: `${CODE}-base.2026-11.pmtiles`, uploaded: at(0) };
    expect(expired([orphan], [], null, at(29))).toEqual([]);
    expect(expired([orphan], [], null, at(31))).toEqual([orphan.key]);
  });
});
