import type { JobHandler } from '../events';

/** E14-03: pede a análise da foto processada. */
export const onPhotoReady: JobHandler = () => Promise.resolve();

/** E14-02: gera o texto do anúncio. */
export const onAiText: JobHandler = () => Promise.resolve();

/** E14-03: classifica as fotos. */
export const onAiPhotos: JobHandler = () => Promise.resolve();
