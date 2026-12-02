// `notifications.*` (E11): Web Push do painel e preferências de aviso (RF-52, RF-57).
import { z } from 'zod';

import { HttpUrl, text } from '../primitives';
import { Done, fnFactory } from './common';

const fn = fnFactory('E11');

export const PushSubscriptionInput = z.strictObject({
  endpoint: HttpUrl,
  chaves: z.strictObject({ p256dh: text(200), auth: text(100) }),
});

export const NotificationPreferences = z.strictObject({
  /** Opt-in para o WhatsApp do número da plataforma (D22). */
  whatsapp: z.boolean(),
  email: z.boolean(),
  push: z.boolean(),
  resumoDiario: z.boolean(),
});
export type NotificationPreferences = z.infer<typeof NotificationPreferences>;

export const notificationsFns = {
  subscribePush: fn('membro', PushSubscriptionInput, Done),
  unsubscribePush: fn('membro', z.strictObject({ endpoint: HttpUrl }), Done),
  /** Sem `alterar`, só lê. */
  preferences: fn(
    'membro',
    z.strictObject({ alterar: NotificationPreferences.partial().optional() }),
    NotificationPreferences,
  ),
};
