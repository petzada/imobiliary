import type { JobHandler } from '../events';

/** E13-05: atualiza o feed VRSync. */
export const onListingChanged: JobHandler = () => Promise.resolve();

/** E13-05: atualiza o feed VRSync. */
export const onListingPublished: JobHandler = () => Promise.resolve();
