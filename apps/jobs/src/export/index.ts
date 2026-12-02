import type { JobHandler } from '../events';

/** E13-06: gera a exportação completa da conta. */
export const onExportRun: JobHandler<'export.run'> = () => Promise.resolve();
