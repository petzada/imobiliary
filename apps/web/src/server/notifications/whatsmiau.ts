// Webhook do WhatsMiau (§10.5.3): o provedor não assina com HMAC, então a autenticação é um
// segredo em header, comparado em tempo constante. O corpo tem dado pessoal: nada dele vai para
// log; fica gravado só o estado da sessão e a confirmação de entrega (`webhook_event`).
// Sem APIs do Worker: os testes rodam este mesmo código.
import { type Database, type Transaction, webhookEvent } from '@imobiliary/db';
import {
  apiError,
  type ErrorCode,
  ERRORS,
  type QueueMessage,
  queueMessage,
  WHATSMIAU_SECRET_HEADER,
  WhatsmiauWebhook,
} from '@imobiliary/shared/contracts';
import {
  eventoDaSessao,
  FONTE_ENTREGA,
  FONTE_SESSAO,
  idDoAlertaDeWhatsapp,
  lerEventoDaSessao,
  situacaoDaSessao,
  type SituacaoDaSessao,
} from '@imobiliary/shared/notify';
import { desc, eq } from 'drizzle-orm';

export const SEGREDO_MINIMO = 16;
const CORPO_MAXIMO = 100_000;
/** `date_time` só vale se tiver fuso e estiver perto do relógio do servidor. */
const FOLGA_DO_RELOGIO_MS = 10 * 60_000;

export interface ContextoDoWebhook {
  /** `WHATSMIAU_WEBHOOK_SECRET`. Sem ele, o webhook fica fechado. */
  segredo: string | undefined;
  /** Instância do número da plataforma; eventos de outra são ignorados. */
  instancia?: string | undefined;
  comBanco: <T>(usar: (db: Database) => Promise<T>) => Promise<T>;
  publicar: (mensagem: QueueMessage) => Promise<unknown>;
  agora?: () => Date;
}

type Banco = Database | Transaction;

const recusar = (code: ErrorCode) =>
  Response.json(apiError(code), {
    status: ERRORS[code].status,
    headers: { 'cache-control': 'no-store' },
  });

const aceitar = () => Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });

const resumo = async (valor: string) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(valor)));

/** Compara os resumos inteiros: o tempo não diz quanto do segredo estava certo. */
export async function segredoConfere(recebido: string | null, esperado: string) {
  const [a, b] = await Promise.all([resumo(recebido ?? ''), resumo(esperado)]);
  let diferenca = recebido === null ? 1 : 0;
  for (let i = 0; i < a.length; i++) diferenca |= a[i]! ^ b[i]!;
  return diferenca === 0;
}

function instante(dateTime: unknown, agora: Date) {
  if (typeof dateTime !== 'string' || !/(Z|[+-]\d\d:?\d\d)$/.test(dateTime)) return agora;
  const lido = new Date(dateTime);
  const perto = Math.abs(lido.getTime() - agora.getTime()) <= FOLGA_DO_RELOGIO_MS;
  return perto ? lido : agora;
}

const eventos = (db: Banco, limite: number) =>
  db
    .select({ id: webhookEvent.eventoId })
    .from(webhookEvent)
    .where(eq(webhookEvent.fonte, FONTE_SESSAO))
    .orderBy(desc(webhookEvent.eventoId))
    .limit(limite);

/** Para `admin.whatsappStatus` (E16-05, RF-95). `null`: o WhatsMiau ainda não informou nada. */
export async function lerSessaoDoWhatsapp(db: Banco): Promise<SituacaoDaSessao | null> {
  const linhas = await eventos(db, 200);
  return situacaoDaSessao(linhas.map((linha) => linha.id));
}

const gravar = (db: Banco, fonte: string, eventoId: string, agora: Date) =>
  db
    .insert(webhookEvent)
    .values({ fonte, eventoId, processadoEm: agora })
    .onConflictDoNothing({ target: [webhookEvent.fonte, webhookEvent.eventoId] });

async function registrar(
  db: Database,
  evento: WhatsmiauWebhook,
  { publicar }: ContextoDoWebhook,
  agora: Date,
) {
  if (evento.event === 'messages.update') {
    const { keyId, messageId, status } = evento.data as Record<string, unknown>;
    const id = keyId ?? messageId;
    if (typeof id !== 'string' || !/^[\w.:-]{1,200}$/.test(id)) return;
    if (status !== 'DELIVERY_ACK' && status !== 'READ') return;
    await gravar(db, FONTE_ENTREGA, `${id}|${status}`, agora);
    return;
  }
  const quando = instante(evento.date_time, agora);
  const { state } = evento.data;
  const [ultimo] = await eventos(db, 1);
  const anterior = ultimo && lerEventoDaSessao(ultimo.id);
  const caiu =
    state === 'close' && (!anterior || (anterior.estado !== 'close' && quando >= anterior.quando));
  // Publica antes de gravar: se a publicação falhar, o reenvio do provedor tenta de novo, e o id
  // por hora impede e-mail repetido.
  if (caiu) {
    await publicar(
      queueMessage(
        'notify.send',
        {
          destinatario: { tipo: 'plataforma' },
          aviso: { modelo: 'whatsapp_desconectado', desde: quando.toISOString() },
        },
        { id: idDoAlertaDeWhatsapp(quando), ocorridoEm: agora.toISOString() },
      ),
    );
  }
  await gravar(db, FONTE_SESSAO, eventoDaSessao(quando, state, evento.instance), agora);
}

export async function atenderWhatsmiau(
  request: Request,
  contexto: ContextoDoWebhook,
): Promise<Response> {
  const { segredo, instancia, comBanco, agora = () => new Date() } = contexto;
  if (!segredo || segredo.length < SEGREDO_MINIMO) return recusar('servico_indisponivel');
  const recebido = request.headers.get(WHATSMIAU_SECRET_HEADER);
  if (!(await segredoConfere(recebido, segredo))) return recusar('assinatura_invalida');

  const texto = await request.text();
  if (texto.length > CORPO_MAXIMO) return recusar('validacao');
  let json: unknown;
  try {
    json = JSON.parse(texto);
  } catch {
    return recusar('validacao');
  }
  const evento = WhatsmiauWebhook.safeParse(json);
  if (!evento.success) return recusar('validacao');
  if (instancia && evento.data.instance !== instancia) return aceitar();
  await comBanco((db) => registrar(db, evento.data, contexto, agora()));
  return aceitar();
}
