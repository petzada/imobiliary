import type { JobHandler } from '../events';

/** E11-04: entrega o aviso pelo canal disponível. */
export const onNotifySend: JobHandler = () => Promise.resolve();
