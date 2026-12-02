// `photos.*` (E10). Stubs de demonstração: troque o corpo do `handler` pela
// implementação real, com checagem de sessão e organização.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnStub } from '../stubs/fn';

export const photosCreateUploadUrl = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'photos.createUploadUrl'>) => data)
  .handler(({ data }) => fnStub('photos.createUploadUrl', data));

export const photosCompleteUpload = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'photos.completeUpload'>) => data)
  .handler(({ data }) => fnStub('photos.completeUpload', data));

export const photosReorder = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'photos.reorder'>) => data)
  .handler(({ data }) => fnStub('photos.reorder', data));

export const photosSetCover = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'photos.setCover'>) => data)
  .handler(({ data }) => fnStub('photos.setCover', data));

export const photosRemove = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'photos.remove'>) => data)
  .handler(({ data }) => fnStub('photos.remove', data));
