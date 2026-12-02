// Server function fora do §10.5.2: a tela do link do convite, que abre com ou sem sessão. As do
// contrato ficam em `functions.ts`.
import { createServerFn } from '@tanstack/react-start';
import { comAmbiente } from '../org/servidor';
import { verConvite } from './convites';
import type { ConsultaDeConvite } from './entradas';

export const buscarConvite = createServerFn({ method: 'POST' })
  .validator((data: ConsultaDeConvite) => data)
  .handler(({ data }) => comAmbiente('buscarConvite', (ambiente) => verConvite(ambiente, data)));
