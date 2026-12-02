// `POST /api/webhooks/asaas` (§10.5.3). Entrega pelo menos uma vez e sem ordem garantida, então o
// evento é só o aviso de que algo mudou: grava-se o estado lido do Asaas na hora, e o id do evento
// impede o reprocessamento. Sem APIs do Worker; o corpo nunca vai para log (dados pessoais).
import { webhookEvent, withJob, type Database, type Transaction } from '@imobiliary/db';
import {
  apiError,
  ASAAS_TOKEN_HEADER,
  AsaasWebhook,
  ERRORS,
  type ErrorCode,
} from '@imobiliary/shared/contracts';
import { and, eq, sql } from 'drizzle-orm';

import type { Asaas } from './asaas/gateway';
import { espelhar, travarCobranca, type Retrato } from './espelho';

/** O Asaas exige de 32 a 255 caracteres no token do webhook. */
export const TOKEN_MINIMO = 32;
const CORPO_MAXIMO = 100_000;
const FONTE = 'asaas';

export type Resultado = 'aplicado' | 'repetido' | 'ignorado';

interface Alvo {
  tipo: 'cobranca' | 'assinatura' | 'nota';
  id: string;
}

export function alvoDo({ event, payment, subscription, ...resto }: AsaasWebhook): Alvo | null {
  if (event.startsWith('PAYMENT_') && payment) return { tipo: 'cobranca', id: payment.id };
  if (event.startsWith('SUBSCRIPTION_') && subscription) {
    return { tipo: 'assinatura', id: subscription.id };
  }
  const nota = (resto as { invoice?: { id?: unknown } }).invoice;
  if (event.startsWith('INVOICE_') && typeof nota?.id === 'string') {
    return { tipo: 'nota', id: nota.id };
  }
  return null;
}

/** Estado atual no Asaas; `null` para o que não é de uma assinatura. */
async function ler(asaas: Asaas, { tipo, id }: Alvo): Promise<Retrato | null> {
  if (tipo === 'nota') {
    const nota = await asaas.nota(id);
    if (!nota?.payment) return null;
    const retrato = await ler(asaas, { tipo: 'cobranca', id: nota.payment });
    return retrato && { ...retrato, nota };
  }
  if (tipo === 'cobranca') {
    const cobranca = await asaas.cobranca(id);
    const assinatura = cobranca?.subscription && (await asaas.assinatura(cobranca.subscription));
    return assinatura ? { assinatura, cobrancas: [cobranca] } : null;
  }
  const assinatura = await asaas.assinatura(id);
  return assinatura
    ? { assinatura, cobrancas: await asaas.cobrancasDaAssinatura(assinatura.id) }
    : null;
}

/** `false` se o evento já tinha sido recebido. Entra na mesma transação do efeito. */
async function registrar(tx: Transaction, eventoId: string, agora: Date) {
  const novos = await tx
    .insert(webhookEvent)
    .values({ fonte: FONTE, eventoId, processadoEm: agora })
    .onConflictDoNothing()
    .returning({ id: webhookEvent.id });
  return novos.length > 0;
}

export interface DepsDoEvento {
  asaas: Asaas;
  /** Login do papel `imobiliary_jobs`. */
  jobs: Database;
  agora?: Date;
}

export async function processarEvento(
  evento: AsaasWebhook,
  { asaas, jobs, agora = new Date() }: DepsDoEvento,
): Promise<Resultado> {
  const repetido = await withJob(jobs, 'global', (tx) =>
    tx
      .select({ id: webhookEvent.id })
      .from(webhookEvent)
      .where(and(eq(webhookEvent.fonte, FONTE), eq(webhookEvent.eventoId, evento.id))),
  );
  if (repetido.length) return 'repetido';

  const alvo = alvoDo(evento);
  const previa = alvo && (await ler(asaas, alvo));
  const orgId =
    previa &&
    (await withJob(jobs, 'global', async (tx) => {
      const { id, externalReference } = previa.assinatura;
      const { rows } = await tx.execute<{ org_id: string | null }>(
        sql`SELECT app.org_da_cobranca(${id}, ${externalReference ?? null}) AS org_id`,
      );
      return rows[0]?.org_id;
    }));
  // Assunto que não é nosso: confirma, para a fila do Asaas não parar.
  if (!alvo || !orgId) {
    const novo = await withJob(jobs, 'global', (tx) => registrar(tx, evento.id, agora));
    return novo ? 'ignorado' : 'repetido';
  }

  // Se algo falhar daqui em diante, nada fica gravado e o Asaas reentrega.
  return withJob(jobs, { orgId }, async (tx) => {
    await travarCobranca(tx, orgId);
    if (!(await registrar(tx, evento.id, agora))) return 'repetido';
    // Relido com a trava: duas entregas simultâneas não gravam um estado velho por cima do novo.
    const atual = await ler(asaas, alvo);
    return atual && (await espelhar(tx, atual, agora)) ? 'aplicado' : 'ignorado';
  });
}

const recusar = (code: ErrorCode, headers: Record<string, string> = {}) =>
  Response.json(apiError(code), {
    status: ERRORS[code].status,
    headers: { 'cache-control': 'no-store', ...headers },
  });

/** Compara resumos: o tempo da resposta não depende de quantos caracteres batem. */
async function tokenConfere(recebido: string | null, esperado: string | undefined) {
  if (!recebido || !esperado || esperado.length < TOKEN_MINIMO) return false;
  const [a, b] = await Promise.all(
    [recebido, esperado].map(async (valor) => {
      const resumo = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(valor));
      return new Uint8Array(resumo);
    }),
  );
  return a!.reduce((diferenca, byte, i) => diferenca | (byte ^ b![i]!), 0) === 0;
}

export interface OpcoesDoWebhook {
  /** `ASAAS_WEBHOOK_TOKEN`; sem ele, nada passa. */
  token: string | undefined;
  aplicar: (evento: AsaasWebhook) => Promise<Resultado>;
  aoFalhar?: (erro: unknown) => void;
}

export async function receberWebhookAsaas(
  request: Request,
  { token, aplicar, aoFalhar }: OpcoesDoWebhook,
): Promise<Response> {
  if (!(await tokenConfere(request.headers.get(ASAAS_TOKEN_HEADER), token))) {
    return recusar('assinatura_invalida');
  }
  const texto = await request.text();
  let corpo: unknown;
  try {
    corpo = texto.length <= CORPO_MAXIMO ? JSON.parse(texto) : undefined;
  } catch {
    corpo = undefined;
  }
  const evento = AsaasWebhook.safeParse(corpo);
  if (!evento.success) return recusar('validacao');
  try {
    await aplicar(evento.data);
  } catch (erro) {
    aoFalhar?.(erro);
    return recusar('servico_indisponivel', { 'retry-after': '60' });
  }
  return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
}
