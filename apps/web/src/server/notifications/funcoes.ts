// Fora do §10.5.2: o que a tela precisa para inscrever o navegador (E09-05). As do contrato
// ficam em `functions.ts`.
import { vapidDe, type VariaveisPush } from '@imobiliary/shared/notify';
import { createServerFn } from '@tanstack/react-start';
import { env } from 'cloudflare:workers';

import { exigirMembro } from '../org/acesso';
import { comAmbiente } from '../org/servidor';

/** Chave pública VAPID, ou `null` se o ambiente não envia Web Push. */
export const buscarChaveDePush = createServerFn({ method: 'POST' }).handler(() =>
  comAmbiente('chaveDePush', async (ambiente) => {
    await exigirMembro(ambiente);
    return vapidDe(env as unknown as VariaveisPush)?.publica ?? null;
  }),
);
