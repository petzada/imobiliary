// Entradas das funções de conta que não estão no §10.5.2 (criar e trocar de organização).
// Sem imports de servidor: o formulário usa o mesmo esquema.
import { Creci, Id, OrgType, Uf } from '@imobiliary/shared/contracts';
import { z } from 'zod';

export const NovaOrganizacao = z.strictObject({
  tipo: OrgType,
  /** Nome da conta e, até ser editado (E09-04), da vitrine. */
  nome: z.string().trim().min(2, 'Digite o nome').max(80, 'Use no máximo 80 caracteres'),
  /** O tipo (F ou J) sai do tipo da conta. */
  creciNumero: Creci.shape.numero,
  creciUf: Uf,
});
export type NovaOrganizacao = z.input<typeof NovaOrganizacao>;

export const TrocaDeOrganizacao = z.strictObject({ orgId: Id });
export type TrocaDeOrganizacao = z.input<typeof TrocaDeOrganizacao>;
