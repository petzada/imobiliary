// `profile.*` e `org.*` (E09; o suporte é consumido pelo E16-03). RF-60, RF-61, RF-91.
import { z } from 'zod';

import { Membership, Org, OrgSlug, User } from '../org';
import { PhotoUploadFile } from '../photo';
import { AssetUrl, HttpUrl, PersonName, Timestamp } from '../primitives';
import { Done, fnFactory, NoInput, SignedUpload } from './common';
import { Invitation } from './team';

const fn = fnFactory('E09');

export const SUPPORT_GRANT_HOURS = 24;

export const SupportGrant = z.strictObject({
  concedidoEm: Timestamp,
  expiraEm: Timestamp,
  revogadoEm: Timestamp.nullable(),
});
export type SupportGrant = z.infer<typeof SupportGrant>;

export const Profile = z.strictObject({ usuario: User, avatarUrl: AssetUrl.nullable() });
export type Profile = z.infer<typeof Profile>;

export const OrgDetail = z.strictObject({
  organizacao: Org,
  logoUrl: AssetUrl.nullable(),
  vitrineUrl: HttpUrl,
  /** Equipe e convites da tela T16. */
  membros: z.array(
    z.strictObject({
      vinculo: Membership,
      nome: PersonName,
      email: User.shape.email,
      avatarUrl: AssetUrl.nullable(),
    }),
  ),
  convites: z.array(Invitation),
  suporte: SupportGrant.nullable(),
});
export type OrgDetail = z.infer<typeof OrgDetail>;

/** Imagem nova: a resposta traz `envio`. `null` remove a atual. */
const image = PhotoUploadFile.nullable().optional();

export const ProfileUpdate = User.pick({
  nome: true,
  telefone: true,
  creci: true,
  bio: true,
  bairrosAtendidos: true,
  redes: true,
  avisoWhatsappOptin: true,
})
  .partial()
  .extend({ avatar: image })
  .strict();

const org = Org.shape;
export const OrgUpdate = z
  .strictObject({
    nome: org.nome,
    nomeVitrine: org.nomeVitrine,
    slug: org.slug,
    /** Corrigir o CRECI recusado volta a conta para a fila (§7.3). */
    creci: org.creci,
    marcaDagua: org.marcaDagua,
    corretorVeCarteira: org.corretorVeCarteira,
  })
  .partial()
  .extend({ logo: image });

export const profileFns = {
  get: fn('usuario', NoInput, Profile),
  update: fn('usuario', ProfileUpdate, Profile.extend({ envio: SignedUpload.nullable() })),
};

export const orgFns = {
  get: fn('membro', NoInput, OrgDetail),
  update: fn('gestor', OrgUpdate, OrgDetail.extend({ envio: SignedUpload.nullable() })),
  checkSlug: fn(
    'usuario',
    z.strictObject({ slug: OrgSlug }),
    z.strictObject({
      disponivel: z.boolean(),
      motivo: z.enum(['em_uso', 'reservado']).nullable(),
      sugestao: OrgSlug.nullable(),
    }),
  ),
  grantSupportAccess: fn('gestor', NoInput, SupportGrant),
  revokeSupportAccess: fn('gestor', NoInput, Done),
};
