// Webhooks recebidos (PRD §10.5.3). Corpos de terceiros toleram campos extras.
import { z } from 'zod';

import { CodigoIbge, Id, text, Timestamp } from '../primitives';
import { OkResponse } from './public';
import type { Epic } from './version';

/** Autenticado pelo token do Asaas; idempotente por `id` do evento. */
export const AsaasWebhook = z.looseObject({
  id: text(200),
  event: z.string().regex(/^[A-Z0-9_]{1,80}$/),
  dateCreated: z.string().optional(),
  payment: z.looseObject({ id: text(200), subscription: z.string().optional() }).optional(),
  subscription: z.looseObject({ id: text(200) }).optional(),
});
export type AsaasWebhook = z.infer<typeof AsaasWebhook>;

/** Autenticado por segredo em header (o WhatsMiau não assina com HMAC, §13). */
export const WhatsmiauWebhook = z.discriminatedUnion('event', [
  z.looseObject({
    event: z.literal('connection.update'),
    instance: text(120),
    data: z.looseObject({ state: z.enum(['open', 'connecting', 'close']) }),
  }),
  z.looseObject({
    event: z.literal('messages.update'),
    instance: text(120),
    /** Traz dados pessoais: não registrar o corpo em log. */
    data: z.looseObject({}),
  }),
]);
export type WhatsmiauWebhook = z.infer<typeof WhatsmiauWebhook>;

const pipeline = { codigoIbge: CodigoIbge, execucaoId: Id, ocorridoEm: Timestamp };
/** Assinado: HMAC-SHA256 do corpo bruto com o segredo do GitHub Actions. Emite `coverage.published`. */
export const PipelineWebhook = z.discriminatedUnion('status', [
  z.strictObject({ ...pipeline, status: z.literal('publicado'), versao: text(40) }),
  z.strictObject({ ...pipeline, status: z.literal('erro'), erro: text(1000) }),
]);
export type PipelineWebhook = z.infer<typeof PipelineWebhook>;

export const ASAAS_TOKEN_HEADER = 'asaas-access-token';
export const WHATSMIAU_SECRET_HEADER = 'x-webhook-secret';
export const PIPELINE_SIGNATURE_HEADER = 'x-pipeline-signature';

export interface Webhook {
  method: 'POST';
  path: `/api/webhooks/${string}`;
  epico: Epic;
  headers: z.ZodType;
  body: z.ZodType;
  response: typeof OkResponse;
}

const secret = z.string().min(8).max(512);

export const WEBHOOKS = {
  asaas: {
    method: 'POST',
    path: '/api/webhooks/asaas',
    epico: 'E15',
    headers: z.looseObject({ [ASAAS_TOKEN_HEADER]: secret }),
    body: AsaasWebhook,
    response: OkResponse,
  },
  whatsmiau: {
    method: 'POST',
    path: '/api/webhooks/whatsmiau',
    epico: 'E11',
    headers: z.looseObject({ [WHATSMIAU_SECRET_HEADER]: secret }),
    body: WhatsmiauWebhook,
    response: OkResponse,
  },
  pipeline: {
    method: 'POST',
    path: '/api/webhooks/pipeline',
    epico: 'E04',
    headers: z.looseObject({
      [PIPELINE_SIGNATURE_HEADER]: z.string().regex(/^sha256=[0-9a-f]{64}$/),
    }),
    body: PipelineWebhook,
    response: OkResponse,
  },
} as const satisfies Record<string, Webhook>;

export type WebhookName = keyof typeof WEBHOOKS;
