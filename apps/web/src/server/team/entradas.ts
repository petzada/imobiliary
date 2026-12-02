// Entradas fora do §10.5.2 (a tela do link do convite). Sem imports de servidor.
import { teamFns } from '@imobiliary/shared/contracts';
import { z } from 'zod';

export const ConsultaDeConvite = z.strictObject({ token: teamFns.accept.input.shape.token });
export type ConsultaDeConvite = z.input<typeof ConsultaDeConvite>;
