// Decisão do CRECI pela tela, fora do §10.5.2: leva também o CRECI analisado, que o contrato de
// `admin.creciDecide` não tem. A lógica está em `creci.ts`.
import { createServerFn } from '@tanstack/react-start';
import { env } from 'cloudflare:workers';

import { comAmbiente } from '../org/servidor';
import { comBancoAdmin, ipDoPedido } from './banco';
import { decidirCreciVisto, type DecisaoDaTela } from './creci';

export const decidirCreciNaFila = createServerFn({ method: 'POST' })
  .validator((data: DecisaoDaTela) => data)
  .handler(({ data }) =>
    comAmbiente('decidirCreciNaFila', async (ambiente) =>
      decidirCreciVisto(
        ambiente,
        {
          comBanco: comBancoAdmin,
          publicar: (mensagem) => env.QUEUE_NOTIFY_SEND.send(mensagem),
          ipHash: await ipDoPedido(),
        },
        data,
      ),
    ),
  );
