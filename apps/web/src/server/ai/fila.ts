// As filas `ai.text` e `ai.photos` nos bindings do Worker; quem consome é `apps/jobs/src/ai`.
import '@tanstack/react-start/server-only';
import { env } from 'cloudflare:workers';
import type { PublicarNaFila } from './trabalhos';

export const publicarNaFila: PublicarNaFila = (mensagem) =>
  (mensagem.tipo === 'ai.text' ? env.QUEUE_AI_TEXT : env.QUEUE_AI_PHOTOS).send(mensagem);
