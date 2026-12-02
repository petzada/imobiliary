import {
  type CoverageManifest,
  type ListingCard,
  toListingCard,
} from '@imobiliary/shared/contracts';
import { demoListings } from '@imobiliary/shared/stubs';

export const SANTO_ANDRE = '3547809';
export const SAO_CAETANO = '3548807';

const town = (codigoIbge: string, nome: string, bbox: [number, number, number, number]) => ({
  codigoIbge,
  nome,
  uf: 'SP',
  versao: '2026-12-v0',
  bbox,
  arquivos: {
    base: `${codigoIbge}-base.2026-12-v0.pmtiles`,
    predios: `${codigoIbge}-predios.2026-12-v0.pmtiles`,
    dem: `${codigoIbge}-dem.2026-12-v0.pmtiles`,
    arvores: `${codigoIbge}-arvores.2026-12-v0.pmtiles`,
  },
});

export const manifestFixture = (): CoverageManifest => ({
  geradoEm: '2026-12-02T09:00:00+00:00',
  atribuicoes: ['© OpenStreetMap contributors (ODbL)'],
  base: null,
  municipios: [
    town(SANTO_ANDRE, 'Santo André', [-46.59, -23.84, -46.25, -23.58]),
    town(SAO_CAETANO, 'São Caetano do Sul', [-46.6, -23.65, -46.52, -23.59]),
  ],
});

export const demoCards = (): ListingCard[] => demoListings.map(toListingCard);
