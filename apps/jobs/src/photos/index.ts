import type { JobHandler } from '../events';

/** E10-05: processa a foto enviada e publica `photo.ready`. */
export const onPhotoProcess: JobHandler = () => Promise.resolve();

/** E10-05: atualiza a foto processada. */
export const onPhotoReady: JobHandler = () => Promise.resolve();
