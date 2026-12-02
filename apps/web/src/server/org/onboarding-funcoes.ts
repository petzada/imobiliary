// Server functions do onboarding (T8), fora do §10.5.2. A lógica está em `onboarding.ts`.
import { hashIp } from '@imobiliary/shared/consent';
import { createServerFn } from '@tanstack/react-start';
import { env } from 'cloudflare:workers';

import { exigirMembro, type ContextoMembro } from './acesso';
import type { DadosPessoais } from './entradas';
import { concluirOnboarding, lerOnboarding, lerSituacaoDoCreci, salvarDados } from './onboarding';
import { comAmbiente, type AmbienteDoServidor } from './servidor';

const comoMembroDaSessao = <T>(
  rotulo: string,
  usar: (contexto: ContextoMembro, ambiente: AmbienteDoServidor) => Promise<T>,
) => comAmbiente(rotulo, async (ambiente) => usar(await exigirMembro(ambiente), ambiente));

export const buscarOnboarding = createServerFn({ method: 'POST' }).handler(() =>
  comoMembroDaSessao('onboarding', lerOnboarding),
);

export const buscarSituacaoDoCreci = createServerFn({ method: 'POST' }).handler(() =>
  comoMembroDaSessao('situacaoDoCreci', lerSituacaoDoCreci),
);

export const salvarMeusDados = createServerFn({ method: 'POST' })
  .validator((data: DadosPessoais) => data)
  .handler(({ data }) =>
    comoMembroDaSessao('salvarMeusDados', async (contexto, { headers }) => {
      // Segredo `IP_HASH_SALT`: sem ele o aceite não é gravado (nunca há IP sem sal).
      const { IP_HASH_SALT } = env as unknown as { IP_HASH_SALT?: string };
      const ipHash = await hashIp(headers.get('cf-connecting-ip'), IP_HASH_SALT);
      return salvarDados(contexto, data, ipHash);
    }),
  );

export const concluirMeuOnboarding = createServerFn({ method: 'POST' }).handler(() =>
  comoMembroDaSessao('concluirOnboarding', (contexto) =>
    concluirOnboarding(contexto, (mensagem) => env.QUEUE_NOTIFY_SEND.send(mensagem)),
  ),
);
