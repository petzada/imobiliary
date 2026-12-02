// Contrato do estilo do mapa. O motor só conhece isto: o E05-03 troca o tema sem mexer nele.
import type { SunDirection } from '@imobiliary/shared/contracts';
import type {
  BackgroundLayerSpecification,
  FilterSpecification,
  HillshadeLayerSpecification,
  LayerSpecification,
  LightSpecification,
  SkySpecification,
} from 'maplibre-gl';

import type { QualitySettings } from '../quality';

/** Ordem de desenho. Cada faixa recebe as camadas de todos os pacotes antes da seguinte. */
// `contorno` (do destaque) vem antes de todos os volumes: linhas juntas, uma passada de relevo só.
export const SLOTS = [
  'area',
  'relevo',
  'agua',
  'rua-borda',
  'rua',
  'contorno',
  'predio',
  'rotulo',
] as const;
export type Slot = (typeof SLOTS)[number];

export interface PackageRef {
  /** Código IBGE, ou `br` para a base do Brasil. */
  id: string;
  baseSource: string;
  /** `null` na base do Brasil, que não tem prédios. */
  buildingSource: string | null;
}

/** Camadas de prédio de um pacote que o motor endereça: o volume e o contorno do destaque. */
export const volumeLayer = (pkg: string) => `predio.volume.${pkg}`;
export const outlineLayer = (pkg: string) => `contorno.predio.${pkg}`;
/** Só os prédios que podem ser destacados; o `feature-state` decide quando o contorno aparece. */
export const outlineFilter = (features: readonly number[]): FilterSpecification => [
  'in',
  ['id'],
  ['literal', [...features]],
];

/** Sol que ilumina o estilo até o E05-09 calculá-lo pela data. */
export const DEFAULT_SUN: SunDirection = { azimute: 50, elevacao: 38 };

export interface MapTheme {
  sun: SunDirection;
  background: BackgroundLayerSpecification;
  light: LightSpecification;
  sky: SkySpecification;
  /** Sombreado do relevo, entre as áreas e a água. */
  relief: NonNullable<HillshadeLayerSpecification['paint']>;
  /**
   * Ids no formato `{faixa}.{nome}.{pacote}`. Entre perfis só mudam `minzoom`, `maxzoom` e
   * `filter`: é o que o motor reaplica ao trocar de qualidade.
   */
  packageLayers(pkg: PackageRef, settings: QualitySettings): LayerSpecification[];
  /** Camada de prédios dentro do tile (para `feature-state` e para a imersão). */
  buildingSourceLayer: string;
}

export const slotOf = (layerId: string): number => {
  const rank = SLOTS.indexOf(layerId.split('.')[0] as Slot);
  return rank === -1 ? SLOTS.length : rank;
};

/**
 * Antes de qual camada entra uma camada de pacote acrescentada depois: a primeira de uma faixa
 * acima, ou a primeira que não é de pacote (pins, imersão). `undefined` = no topo.
 */
export const insertionPoint = (existing: readonly string[], layerId: string) =>
  existing.find((id) => id !== 'fundo' && slotOf(id) > slotOf(layerId));
