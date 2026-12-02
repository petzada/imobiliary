// API do `@imobiliary/map` (PRD §10.5.4), sem depender de maplibre nem de three.
import { z } from 'zod';

import type { Filters } from './filters';
import type { ListingCard } from './listing';
import { CodigoIbge, GeoPoint, Id, text, Timestamp, Uf } from './primitives';

export const MapMode = z.enum(['vitrine', 'picker', 'admin']);
export type MapMode = z.infer<typeof MapMode>;
/** Perfis de qualidade (§9.4, E05-08). */
export const QualityProfile = z.enum(['alto', 'medio', 'leve', '2d']);
export type QualityProfile = z.infer<typeof QualityProfile>;

export const CameraState = z.strictObject({
  centro: GeoPoint,
  zoom: z.number().min(0).max(24),
  inclinacao: z.number().min(0).max(85),
  /** Graus a partir do norte, no sentido horário. */
  rumo: z.number(),
});
export type CameraState = z.infer<typeof CameraState>;

export const SunDirection = z.strictObject({
  /** Graus a partir do norte, no sentido horário. */
  azimute: z.number().min(0).max(360),
  /** Graus acima do horizonte; negativo à noite. */
  elevacao: z.number().min(-90).max(90),
});
export type SunDirection = z.infer<typeof SunDirection>;

export const NearbyStreet = z.strictObject({
  nome: text(160),
  distanciaM: z.number().min(0),
  /** Meio do trecho: o ponto publicado no nível "rua". */
  pontoMedio: GeoPoint,
});
export type NearbyStreet = z.infer<typeof NearbyStreet>;

export const BuildingClass = z.enum(['casa', 'predio', 'comercial', 'industrial', 'outro']);
export type BuildingClass = z.infer<typeof BuildingClass>;
export const PickedBuilding = z.strictObject({
  id: text(64),
  classe: BuildingClass,
  centroide: GeoPoint,
});
export type PickedBuilding = z.infer<typeof PickedBuilding>;

/** Resultado do modo `picker`. Contém a coordenada exata: uso exclusivo do painel. */
export const PickResult = z.strictObject({
  ...GeoPoint.shape,
  buildingId: text(64).optional(),
  buildingClass: BuildingClass.optional(),
  nearestStreet: text(160).nullable(),
});
export type PickResult = z.infer<typeof PickResult>;

export const CoverageStatus = z.enum(['fila', 'gerando', 'publicado', 'erro']);
export type CoverageStatus = z.infer<typeof CoverageStatus>;
/** Cobertura 3D por município (`municipality_coverage`, RF-93, RF-94). */
export const MunicipalityCoverage = z.strictObject({
  codigoIbge: CodigoIbge,
  nome: text(80),
  uf: Uf,
  status: CoverageStatus,
  versao: text(40).nullable(),
  publicadoEm: Timestamp.nullable(),
  imoveisAguardando: z.int().min(0),
});
export type MunicipalityCoverage = z.infer<typeof MunicipalityCoverage>;

export type UnsupportedReason = 'sem_webgl2' | 'falha_inicial';
type ListingId = z.infer<typeof Id>;

export interface MapViewProps {
  mode: MapMode;
  /** Só a visão pública (ponto publicado); `ListingPublic` também serve. */
  listings: readonly ListingCard[];
  filters?: Filters;
  selectedId?: ListingId | null;
  sunTime?: Date;
  /** Ausente = escolha automática pelo aparelho. */
  quality?: QualityProfile;
  onReady?: () => void;
  onSelect?: (id: ListingId | null) => void;
  onHover?: (id: ListingId | null) => void;
  onCamera?: (camera: CameraState) => void;
  /** Sem WebGL 2: a tela mostra lista e fichas (RF-07). */
  onUnsupported?: (reason: UnsupportedReason) => void;
  /** Modo `picker`. */
  onPick?: (result: PickResult) => void;
  pickValue?: z.infer<typeof GeoPoint> | null;
  /** O pacote não chama o servidor: o painel liga isto a `geo.nearestStreet`. */
  resolveNearestStreet?: (point: z.infer<typeof GeoPoint>) => Promise<NearbyStreet | null>;
}

export interface MapViewHandle {
  flyToListing(id: ListingId): void;
  fitPortfolio(): void;
  orbit(): void;
  setSunTime(date: Date): void;
  setQuality(perfil: QualityProfile): void;
}

/** O E05 expõe, o E06 usa. O pacote de mapa especializa contexto e quadro com os tipos de GPU. */
export interface ImmersionLayer<Context = unknown, Frame = unknown> {
  id: string;
  onAdd(context: Context): void;
  render(frame: Frame): void;
  onRemove(): void;
}

export interface MapImmersionApi<Context = unknown, Frame = unknown> {
  /** Devolve a função que remove a camada. */
  registerImmersion(layer: ImmersionLayer<Context, Frame>): () => void;
  /** Esconde (ou volta a mostrar) a extrusão desses prédios por `feature-state`. */
  setFocusBuildings(ids: readonly (string | number)[], oculto: boolean): void;
  getSunDirection(): SunDirection;
  /** Devolve a função que cancela a inscrição. */
  onQualityChange(listener: (perfil: QualityProfile) => void): () => void;
}
