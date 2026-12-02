import type { JobHandler } from '../events';

/** E07-09: invalida o cache da vitrine. */
export const onListingChanged: JobHandler = () => Promise.resolve();

/** E07-09 e E07-04: invalida o cache e calcula o entorno. */
export const onListingPublished: JobHandler = () => Promise.resolve();

/** E07-09: invalida as vitrines afetadas. */
export const onCoveragePublished: JobHandler = () => Promise.resolve();

/** E07-04: recalcula o entorno. */
export const onPoiUpdated: JobHandler = () => Promise.resolve();
