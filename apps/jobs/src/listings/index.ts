import type { JobHandler } from '../events';

/** E10-06: ciclo de vida dos anúncios (cron diário). */
export const onListingLifecycle: JobHandler = () => Promise.resolve();
