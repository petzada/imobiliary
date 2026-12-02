// `@imobiliary/map` (PRD §10.5.4). Importar daqui não traz o MapLibre: ele vem por `import()`
// quando o `<MapView>` monta.
export { buildingFeatureId } from './buildings';
export { listingCoverage, loadCoverage, type ListingCoverage } from './coverage';
export { matchesFilters } from './listings/filters';
export { MapView } from './MapView';
export type { Transport } from './style/compose';
export type {
  CameraPadding,
  ImmersionContext,
  ImmersionFrame,
  MapImmersion,
  MapViewComponentProps,
  MapViewRef,
} from './types';
export { supportsWebGL2 } from './webgl';
