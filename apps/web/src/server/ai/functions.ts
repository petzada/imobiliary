// `ai.*` (E14). Stubs de demonstração: troque o corpo do `handler` pela
// implementação real, com checagem de sessão e organização.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnStub } from '../stubs/fn';

export const aiGenerateText = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'ai.generateText'>) => data)
  .handler(({ data }) => fnStub('ai.generateText', data));

export const aiAnalyzePhotos = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'ai.analyzePhotos'>) => data)
  .handler(({ data }) => fnStub('ai.analyzePhotos', data));

export const aiUsage = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'ai.usage'>) => data)
  .handler(({ data }) => fnStub('ai.usage', data));
