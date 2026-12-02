// Formato interno de `ai_job.resultado` e `ai_job.erro`, e a visão deles no contrato.
import { z } from 'zod';

import {
  AiJob,
  AiPhotosResult,
  AiTextResult,
  AiTone,
  ApiError,
  apiError,
  type ErrorCode,
  type JobStatus,
} from '../contracts';
import { MENSAGEM_SEM_RESPOSTA, PRAZO_DO_TRABALHO_MS } from './limites';

export const RegistroDoTrabalho = z.object({
  /** O que a mensagem da fila não leva. */
  tom: AiTone.optional(),
  tentativas: z.int().min(0).default(0),
  /** Fim da posse da tentativa em andamento. */
  posseAte: z.iso.datetime().optional(),
  saida: z.unknown().optional(),
});
export type RegistroDoTrabalho = z.infer<typeof RegistroDoTrabalho>;

export const lerRegistro = (resultado: unknown): RegistroDoTrabalho =>
  RegistroDoTrabalho.safeParse(resultado ?? {}).data ?? { tentativas: 0 };

export const gravarErro = (code: ErrorCode, message?: string) =>
  JSON.stringify(apiError(code, message));

export function lerErro(erro: string | null): ApiError {
  try {
    return ApiError.parse(JSON.parse(erro ?? ''));
  } catch {
    return apiError('erro_interno');
  }
}

export interface LinhaDeTrabalho {
  id: string;
  listingId: string | null;
  tipo: 'texto' | 'fotos';
  status: JobStatus;
  resultado: unknown;
  erro: string | null;
  criadoEm: Date;
}

/** Aberto há tempo demais: a mensagem se perdeu ou foi para a fila morta. */
export const trabalhoPerdido = (linha: LinhaDeTrabalho, agora: Date) =>
  (linha.status === 'pendente' || linha.status === 'processando') &&
  agora.getTime() - linha.criadoEm.getTime() > PRAZO_DO_TRABALHO_MS;

export function paraAiJob(linha: LinhaDeTrabalho, agora = new Date()): AiJob {
  const perdido = trabalhoPerdido(linha, agora);
  const status = perdido ? 'erro' : linha.status;
  const saida = status === 'concluido' ? lerRegistro(linha.resultado).saida : null;
  const formato = linha.tipo === 'texto' ? AiTextResult : AiPhotosResult;
  return AiJob.parse({
    jobId: linha.id,
    listingId: linha.listingId,
    tipo: linha.tipo,
    status,
    erro: perdido
      ? apiError('servico_indisponivel', MENSAGEM_SEM_RESPOSTA)
      : status === 'erro'
        ? lerErro(linha.erro)
        : null,
    criadoEm: linha.criadoEm.toISOString(),
    resultado: formato.safeParse(saida).data ?? null,
  });
}
