import type { JobHandler } from '../events';

/** E04-09: verifica a cobertura 3D e, se faltar, publica `coverage.expand`. */
export const onListingChanged: JobHandler = () => Promise.resolve();

/** E04-09: verifica a cobertura 3D e, se faltar, publica `coverage.expand`. */
export const onListingPublished: JobHandler = () => Promise.resolve();

/** E04-09: gera o 3D do município. */
export const onCoverageExpand: JobHandler = () => Promise.resolve();

/** E04-09: avisa os interessados por `notify.send`. */
export const onCoveragePublished: JobHandler = () => Promise.resolve();
