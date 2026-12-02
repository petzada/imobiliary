// `domains.*` (E17): um domínio próprio por organização no MVP.
import { z } from 'zod';

import { OrgSlug } from '../org';
import { Id, text, Timestamp } from '../primitives';
import { Done, fnFactory, NoInput } from './common';

const fn = fnFactory('E17');

export const Hostname = z
  .string()
  .trim()
  .toLowerCase()
  .max(253)
  .regex(/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/, 'Domínio inválido')
  .refine((host) => !/(^|\.)imobiliary\.com\.br$/.test(host), 'Use um domínio seu');

export const DomainStatus = z.enum(['pendente', 'verificando', 'ativo', 'erro']);
export type DomainStatus = z.infer<typeof DomainStatus>;

export const Domain = z.strictObject({
  id: Id,
  host: Hostname,
  status: DomainStatus,
  motivoErro: text(300).nullable(),
  instrucoes: z.array(
    z.strictObject({ tipo: z.enum(['CNAME', 'TXT']), nome: text(253), valor: text(512) }),
  ),
  verificadoEm: Timestamp.nullable(),
});
export type Domain = z.infer<typeof Domain>;

export const domainsFns = {
  add: fn('gestor', z.strictObject({ host: Hostname }), Domain),
  status: fn(
    'gestor',
    NoInput,
    z.strictObject({ subdominio: OrgSlug, dominio: Domain.nullable() }),
  ),
  remove: fn('gestor', z.strictObject({ domainId: Id }), Done),
};
