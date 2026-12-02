// `ai.*` (E14): pede texto e fotos às filas e mostra o uso do mês. Organização e usuário vêm da
// sessão (`../org/README.md`); a IA só é chamada pelo Worker de filas.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnDaOrganizacao } from '../org/servidor';
import { publicarNaFila } from './fila';
import { analisarFotos, consultarUso, gerarTexto } from './trabalhos';

export const aiGenerateText = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'ai.generateText'>) => data)
  .handler(({ data }) =>
    fnDaOrganizacao('ai.generateText', data, (contexto, entrada) =>
      gerarTexto(contexto, entrada, publicarNaFila),
    ),
  );

export const aiAnalyzePhotos = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'ai.analyzePhotos'>) => data)
  .handler(({ data }) =>
    fnDaOrganizacao('ai.analyzePhotos', data, (contexto, entrada) =>
      analisarFotos(contexto, entrada, publicarNaFila),
    ),
  );

export const aiUsage = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'ai.usage'>) => data)
  .handler(({ data }) => fnDaOrganizacao('ai.usage', data, consultarUso));
