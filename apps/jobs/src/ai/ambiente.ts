// Variáveis da IA no Worker de filas. `ANTHROPIC_API_KEY` é segredo (`wrangler secret`, ou
// `apps/jobs/.dev.vars` na execução local); o resto são variáveis comuns.
import { AI_MODELS, type AiModel, type ClienteDeIa, DEFAULT_AI_MODEL } from '@imobiliary/shared/ai';
import { clienteAnthropic } from './anthropic';
import { clienteGravado } from './gravado';

export interface AmbienteDeIa {
  ANTHROPIC_API_KEY?: string;
  /** `gravado`: sem chave, responde a IA falsa (só dev e preview). */
  AI_SEM_CHAVE?: string;
  /** Padrão: Haiku. `claude-sonnet-5-5` liga o Sonnet naquele recurso. */
  AI_MODEL_TEXT?: string;
  AI_MODEL_PHOTOS?: string;
}

/** `undefined`: sem chave e sem permissão para fingir. O trabalho termina em erro. */
export function clienteDoAmbiente(env: AmbienteDeIa): ClienteDeIa | undefined {
  if (env.ANTHROPIC_API_KEY) return clienteAnthropic(env.ANTHROPIC_API_KEY);
  return env.AI_SEM_CHAVE === 'gravado' ? clienteGravado() : undefined;
}

export function modeloDoAmbiente(env: AmbienteDeIa, tipo: 'texto' | 'fotos'): AiModel {
  const configurado = tipo === 'texto' ? env.AI_MODEL_TEXT : env.AI_MODEL_PHOTOS;
  if (!configurado) return DEFAULT_AI_MODEL;
  const modelo = AI_MODELS.find((m) => m === configurado);
  // Modelo sem preço configurado não é chamado: o teto dependeria de um chute.
  if (!modelo) throw new Error('Modelo de IA configurado não está na tabela de preços');
  return modelo;
}
