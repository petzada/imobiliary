import type { JobHandler } from '../events';

/** E18-04: aplica a política de retenção (cron diário). */
export const onRetentionRun: JobHandler = () => Promise.resolve();
