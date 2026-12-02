// Entradas das funções de conta que não estão no §10.5.2 (criar e trocar de organização e o
// onboarding). Sem imports de servidor: o formulário usa o mesmo esquema.
import { Creci, Id, OrgType, PersonName, PhoneBr, Uf } from '@imobiliary/shared/contracts';
import { z } from 'zod';

/** Versão do texto que a pessoa marcou (`consentCheckbox`); `null` = caixa desmarcada. */
const aceite = z.string().max(20).nullable();

export const DadosPessoais = z.strictObject({
  nome: PersonName,
  /** WhatsApp. */
  telefone: PhoneBr,
  termos: aceite,
  dpa: aceite,
  avisoWhatsapp: aceite,
});
export type DadosPessoais = z.input<typeof DadosPessoais>;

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
