// `municipality_coverage` segue o manifesto publicado, com o papel de jobs.
import { municipalityCoverage } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import type { CoverageManifest } from '@imobiliary/shared/contracts';
import { asc } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { syncCoverage, UNPUBLISHED } from './cobertura';

let owner: TestDatabase;
let jobs: Awaited<ReturnType<typeof connectAs>>;

beforeAll(async () => {
  owner = await createTestDatabase();
  jobs = await connectAs(owner.url, 'jobs');
});
afterAll(async () => {
  await jobs?.close();
  await owner?.drop();
});

const town = (codigoIbge: string, versao: string): CoverageManifest['municipios'][number] => ({
  codigoIbge,
  nome: `Cidade ${codigoIbge}`,
  uf: 'SP',
  versao,
  bbox: [-46.6, -23.8, -46.4, -23.6],
  arquivos: { base: 'a.pmtiles', predios: 'b.pmtiles', dem: 'c.pmtiles', arvores: null },
});
const manifest = (...municipios: CoverageManifest['municipios']): CoverageManifest => ({
  geradoEm: '2026-12-02T12:00:00Z',
  atribuicoes: ['© OpenStreetMap contributors (ODbL)'],
  base: null,
  municipios,
});
const rows = () =>
  owner.db.select().from(municipalityCoverage).orderBy(asc(municipalityCoverage.codigoIbge));

it('publica, mantém a data sem versão nova e marca o que o rollback tirou do ar', async () => {
  const first = manifest(town('3547809', '2026-12'));
  const second = manifest(town('3547809', '2026-12-r2'), town('3548807', '2026-12'));
  const [monday, tuesday, wednesday] = [1, 2, 3].map((day) => new Date(Date.UTC(2026, 11, day)));

  await syncCoverage(jobs.db, first, null, monday);
  await syncCoverage(jobs.db, first, null, tuesday);
  expect(await rows()).toMatchObject([
    { codigoIbge: '3547809', status: 'publicado', versao: '2026-12', publicadoEm: monday },
  ]);

  await syncCoverage(jobs.db, second, first, tuesday);
  expect((await rows()).map((row) => [row.versao, row.publicadoEm])).toEqual([
    ['2026-12-r2', tuesday],
    ['2026-12', tuesday],
  ]);

  const done = await syncCoverage(jobs.db, first, second, wednesday);
  expect(done).toEqual({ publicados: 1, despublicados: 1 });
  expect(await rows()).toMatchObject([
    { versao: '2026-12', status: 'publicado', erro: null, publicadoEm: wednesday },
    { versao: null, status: 'erro', erro: UNPUBLISHED, publicadoEm: null },
  ]);
});
