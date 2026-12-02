// Contrato do estilo do mapa. O motor só conhece isto: o E05-03 troca o tema sem mexer nele.
import type { SunDirection } from '@imobiliary/shared/contracts';
import type {
  BackgroundLayerSpecification,
  LayerSpecification,
  LightSpecification,
  SkySpecification,
} from 'maplibre-gl';

/** Ordem de desenho. Cada faixa recebe as camadas de todos os pacotes antes da seguinte. */
export const SLOTS = ['area', 'agua', 'rua-borda', 'rua', 'predio', 'rotulo'] as const;
export type Slot = (typeof SLOTS)[number];

export interface PackageRef {
  /** Código IBGE, ou `br` para a base do Brasil. */
  id: string;
  versao: string;
  baseSource: string;
  /** `null` na base do Brasil, que não tem prédios. */
  buildingSource: string | null;
}

/** Sol que ilumina o estilo até o E05-09 calculá-lo pela data. */
export const DEFAULT_SUN: SunDirection = { azimute: 50, elevacao: 38 };

export interface MapTheme {
  sun: SunDirection;
  background: BackgroundLayerSpecification;
  light: LightSpecification;
  sky: SkySpecification;
  /** Ids no formato `{faixa}.{nome}.{pacote}`. */
  packageLayers(pkg: PackageRef, buildingMinZoom: number): LayerSpecification[];
  /** Camada de prédios dentro do tile (para `feature-state` e para a imersão). */
  buildingSourceLayer(versao: string): string;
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
