// Tipos públicos do pacote: o contrato do §10.5.4 mais o que só o `@imobiliary/map` sabe.
// Só tipos: nada aqui pode levar maplibre nem zod para o pacote inicial da tela.
import type {
  ImmersionLayer,
  MapImmersionApi,
  MapViewHandle,
  MapViewProps,
} from '@imobiliary/shared/contracts';
import type { CustomRenderMethodInput, Map } from 'maplibre-gl';
import type { CSSProperties, Ref } from 'react';

import type { ListingCoverage } from './coverage';
import type { Transport } from './style/compose';

export interface ImmersionContext {
  map: Map;
  gl: WebGLRenderingContext | WebGL2RenderingContext;
  /** Fontes de prédios incluídas até aqui, para `querySourceFeatures`. */
  buildings: () => { source: string; sourceLayer: string }[];
  /** TileJSON das árvores dos pacotes incluídos (camada em z15). O estilo não as carrega. */
  trees: () => { url: string; sourceLayer: string }[];
}
export type ImmersionFrame = CustomRenderMethodInput;
export type MapImmersion = ImmersionLayer<ImmersionContext, ImmersionFrame>;

export type MapViewRef = MapViewHandle & MapImmersionApi<ImmersionContext, ImmersionFrame>;

/** Faixas da tela cobertas por painéis (lista, ficha, folha inferior), em px. */
export type CameraPadding = Partial<Record<'top' | 'right' | 'bottom' | 'left', number>>;

export type MapViewComponentProps = MapViewProps & {
  /** Origem do Worker de tiles, sem barra no fim. */
  tilesUrl: string;
  /** Padrão `xyz`; ver `Transport`. */
  transport?: Transport;
  /** O voo e o enquadramento desviam daqui: o alvo não fica sob a ficha. */
  cameraPadding?: CameraPadding;
  /** Imóvel sob o cursor na lista; o do mapa vem por `onHover`. */
  hoveredId?: string | null;
  /** URL base do sprite de pins (`@imobiliary/ui/pins`). Padrão `/sprites/pins`. */
  spriteUrl?: string;
  /** Quem da carteira tem pacote 3D. Sem nenhum e sem base 2D, o mapa não é montado. */
  onCoverage?: (coverage: ListingCoverage) => void;
  className?: string;
  style?: CSSProperties;
  ref?: Ref<MapViewRef>;
};
