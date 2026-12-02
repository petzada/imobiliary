import type { CoverageManifest, ListingCard } from '@imobiliary/shared/contracts';
import { CoverageManifest as Schema } from '@imobiliary/shared/contracts';
import { demoListings } from '@imobiliary/shared/stubs';
import { describe, expect, it } from 'vitest';

import {
  checkManifest,
  listingCoverage,
  packageForTile,
  selectPackages,
  unionBbox,
} from './coverage';
import { manifestFixture, SANTO_ANDRE, SAO_CAETANO } from './test/fixtures';

const inTown = (codigoIbge: string): ListingCard => {
  const [listing] = demoListings;
  return { ...listing!, localizacao: { ...listing!.localizacao, codigoIbge } };
};

describe('coverage.json', () => {
  it('aceita o formato do contrato e recusa o incompleto', () => {
    const manifest = manifestFixture();
    expect(Schema.parse(manifest)).toEqual(manifest);
    expect(checkManifest(manifest)).toBe(manifest);
    const broken = { ...manifest, municipios: [{ codigoIbge: '3547809' }] };
    for (const value of [null, {}, broken]) expect(() => checkManifest(value)).toThrow('inválido');
  });

  it('na vitrine só entram os municípios da carteira; no painel, todos', () => {
    const manifest = manifestFixture();
    const codes = (mode: 'vitrine' | 'picker', listings: ListingCard[]) =>
      selectPackages(manifest, listings, mode).map((town) => town.codigoIbge);
    expect(codes('vitrine', [inTown(SANTO_ANDRE)])).toEqual([SANTO_ANDRE]);
    expect(codes('picker', [inTown(SANTO_ANDRE)])).toEqual([SANTO_ANDRE, SAO_CAETANO]);
    expect(codes('vitrine', [])).toEqual([SANTO_ANDRE, SAO_CAETANO]);
    expect(codes('vitrine', [inTown('3550308')])).toEqual([]);
  });

  it('diz quem está sem pacote 3D e se há base 2D', () => {
    const manifest: CoverageManifest = manifestFixture();
    const listings = [inTown('3550308'), inTown(SANTO_ANDRE), inTown(SANTO_ANDRE)];
    expect(listingCoverage(manifest, listings)).toEqual({
      cobertos: [SANTO_ANDRE],
      semCobertura: ['3550308'],
      base2d: false,
    });
  });

  it('acha um pacote para cada tile de relevo dentro da cobertura', () => {
    const { municipios } = manifestFixture();
    // z14 do centro de Santo André (6074 × 9302) e um tile no meio do oceano.
    expect(packageForTile(municipios, 14, 6074, 9302)?.codigoIbge).toBe(SANTO_ANDRE);
    expect(packageForTile(municipios, 8, 94, 145)).toBeDefined();
    expect(packageForTile(municipios, 14, 100, 100)).toBeUndefined();
    expect(unionBbox([])).toBeNull();
    expect(unionBbox(municipios.map((town) => town.bbox))).toEqual([-46.6, -23.84, -46.25, -23.58]);
  });
});
