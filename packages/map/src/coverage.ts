// Leitura do `coverage.json` e escolha dos pacotes por município (PRD §9.1, §9.2, D19).
import type { CoverageManifest, ListingCard, MapMode } from '@imobiliary/shared/contracts';

export type Municipality = CoverageManifest['municipios'][number];
/** Oeste, sul, leste, norte. */
export type Bbox = Municipality['bbox'];

/** Municípios da carteira com e sem pacote 3D: a tela usa para o aviso (RF-07, E07-08). */
export interface ListingCoverage {
  cobertos: string[];
  semCobertura: string[];
  /** Há base 2D do Brasil para mostrar quem está sem pacote (D32). */
  base2d: boolean;
}

// Sem zod no navegador (orçamento da §9.7): confere só o que o mapa usa.
export function checkManifest(value: unknown): CoverageManifest {
  const manifest = value as Partial<CoverageManifest> | null;
  const valid =
    Array.isArray(manifest?.atribuicoes) &&
    Array.isArray(manifest.municipios) &&
    manifest.municipios.every(
      (town) =>
        typeof town?.codigoIbge === 'string' &&
        town.bbox?.length === 4 &&
        [town.arquivos?.base, town.arquivos?.predios, town.arquivos?.dem].every(
          (file) => typeof file === 'string',
        ),
    );
  if (!valid) throw new Error('coverage.json inválido');
  return manifest as CoverageManifest;
}

export async function loadCoverage(
  tilesUrl: string,
  signal?: AbortSignal,
): Promise<CoverageManifest> {
  const response = await fetch(`${tilesUrl}/coverage.json`, { signal });
  if (!response.ok) throw new Error(`coverage.json: HTTP ${response.status}`);
  return checkManifest(await response.json());
}

const towns = (listings: readonly ListingCard[]) =>
  new Set(listings.map((listing) => listing.localizacao.codigoIbge));

export function listingCoverage(
  manifest: CoverageManifest,
  listings: readonly ListingCard[],
): ListingCoverage {
  const published = new Set(manifest.municipios.map((town) => town.codigoIbge));
  const wanted = [...towns(listings)].sort();
  return {
    cobertos: wanted.filter((code) => published.has(code)),
    semCobertura: wanted.filter((code) => !published.has(code)),
    base2d: manifest.base !== null,
  };
}

/**
 * Pacotes que viram fontes do estilo: na vitrine, os municípios da carteira (§9.1); no painel e
 * no admin, e com a carteira vazia, todos os publicados (o MapLibre só baixa o que está na vista).
 */
export function selectPackages(
  manifest: CoverageManifest,
  listings: readonly ListingCard[],
  mode: MapMode,
): Municipality[] {
  if (mode !== 'vitrine' || listings.length === 0) return manifest.municipios;
  const wanted = towns(listings);
  return manifest.municipios.filter((town) => wanted.has(town.codigoIbge));
}

export function unionBbox(boxes: readonly Bbox[]): Bbox | null {
  if (!boxes.length) return null;
  return boxes.reduce(([w, s, e, n], [w2, s2, e2, n2]) => [
    Math.min(w, w2),
    Math.min(s, s2),
    Math.max(e, e2),
    Math.max(n, n2),
  ]);
}

const tileX = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z);
const tileY = (lat: number, z: number) => {
  const rad = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * 2 ** z);
};

/**
 * Um pacote que tenha o tile de relevo: cada um traz inteiros os tiles que tocam o seu bbox, e os
 * tiles comuns a vizinhos são idênticos (E04-03).
 */
export function packageForTile(
  municipalities: readonly Municipality[],
  z: number,
  x: number,
  y: number,
): Municipality | undefined {
  return municipalities.find(({ bbox: [west, south, east, north] }) => {
    return (
      x >= tileX(west, z) && x <= tileX(east, z) && y >= tileY(north, z) && y <= tileY(south, z)
    );
  });
}

export const archiveName = (file: string) => file.replace(/\.pmtiles$/, '');
