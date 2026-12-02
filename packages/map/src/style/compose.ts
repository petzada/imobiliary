// Fontes por pacote de município e a montagem do estilo (PRD §9.1, §9.3).
import type { CoverageManifest } from '@imobiliary/shared/contracts';
import type { LayerSpecification, SourceSpecification, StyleSpecification } from 'maplibre-gl';

import { archiveName, type Municipality } from '../coverage';
import type { QualitySettings } from '../quality';
import { type MapTheme, type PackageRef, slotOf } from './theme';

/**
 * Como o vetor chega: `xyz` (padrão) pede cada tile numa URL própria, que o cache do navegador
 * guarda; `pmtiles` lê o arquivo por HTTP range, e o Chrome não reaproveita respostas 206: a
 * mesma faixa desce várias vezes (ADR 0001, achado 1).
 */
export type Transport = 'xyz' | 'pmtiles';

export const vectorUrl = (tilesUrl: string, transport: Transport, file: string) =>
  transport === 'pmtiles'
    ? `pmtiles://${tilesUrl}/${file}`
    : `${tilesUrl}/${archiveName(file)}.json`;

/** Camada das árvores em `{ibge}-arvores` (E04-05), lida só pela imersão: o estilo não a baixa. */
export const TREES_LAYER = 'trees';

export const townPackage = (town: Municipality): PackageRef => ({
  id: town.codigoIbge,
  baseSource: `base-${town.codigoIbge}`,
  buildingSource: `predios-${town.codigoIbge}`,
});

/** A base 2D do Brasil (E04-08), quando publicada, segue as camadas do pacote municipal. */
export const countryPackage = (): PackageRef => ({
  id: 'br',
  baseSource: 'base-br',
  buildingSource: null,
});

export function packageSources(
  tilesUrl: string,
  transport: Transport,
  town: Municipality,
): Record<string, SourceSpecification> {
  const { baseSource, buildingSource } = townPackage(town);
  const vector = (file: string): SourceSpecification => ({
    type: 'vector',
    url: vectorUrl(tilesUrl, transport, file),
  });
  return {
    [baseSource]: vector(town.arquivos.base),
    [buildingSource!]: vector(town.arquivos.predios),
  };
}

export interface StyleInput {
  theme: MapTheme;
  tilesUrl: string;
  transport: Transport;
  base: CoverageManifest['base'];
  towns: readonly Municipality[];
  terrain: SourceSpecification;
  settings: QualitySettings;
}

export const TERRAIN_SOURCE = 'relevo';
export const RELIEF_LAYER = 'relevo';
export const reliefVisibility = (settings: QualitySettings) =>
  settings.relief ? 'visible' : 'none';

export const terrainOf = (settings: QualitySettings) =>
  settings.terrainExaggeration === null
    ? null
    : { source: TERRAIN_SOURCE, exaggeration: settings.terrainExaggeration };

export function composeStyle(input: StyleInput): StyleSpecification {
  const { theme, tilesUrl, transport, base, towns, settings } = input;
  const sources: Record<string, SourceSpecification> = { [TERRAIN_SOURCE]: input.terrain };
  const packages = towns.map(townPackage);
  if (base) {
    sources['base-br'] = { type: 'vector', url: vectorUrl(tilesUrl, transport, base) };
    packages.unshift(countryPackage());
  }
  for (const town of towns) Object.assign(sources, packageSources(tilesUrl, transport, town));
  const relief: LayerSpecification = {
    id: RELIEF_LAYER,
    type: 'hillshade',
    source: TERRAIN_SOURCE,
    layout: { visibility: reliefVisibility(settings) },
    paint: theme.relief,
  };
  const layers = [relief, ...packages.flatMap((pkg) => theme.packageLayers(pkg, settings))].sort(
    (a, b) => slotOf(a.id) - slotOf(b.id),
  );
  const terrain = terrainOf(settings);
  return {
    version: 8,
    sources,
    layers: [theme.background, ...layers],
    light: theme.light,
    sky: theme.sky,
    ...(terrain ? { terrain } : {}),
  };
}
