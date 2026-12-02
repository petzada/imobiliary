// Mapeamento do Better Auth (D11) para este esquema. A E09 aplica assim:
//   betterAuth({
//     database: drizzleAdapter(db, { provider: 'pg', schema: authSchema }),
//     user: authUserOptions,
//     rateLimit: { storage: 'database' },
//     plugins: [organization({ schema: authOrganizationSchema }), twoFactor()],
//   })
import * as tables from './schema/auth';

export const authSchema = {
  user: tables.user,
  session: tables.session,
  account: tables.account,
  verification: tables.verification,
  twoFactor: tables.twoFactor,
  rateLimit: tables.rateLimit,
  organization: tables.organization,
  member: tables.membership,
  invitation: tables.invitation,
};

const texto = { type: 'string', required: false } as const;
const opcao = { type: 'boolean', required: false } as const;
/** Só o servidor grava: o cliente não pode se aprovar nem mudar de plano. */
const doServidor = { required: false, input: false } as const;

// `bairrosAtendidos` e `redes` ficam fora: quem grava é o perfil (`profile.*`), não o Better Auth.
export const authUserOptions = {
  fields: {
    name: 'nome',
    emailVerified: 'emailVerificado',
    image: 'avatar',
    createdAt: 'criadoEm',
    updatedAt: 'atualizadoEm',
  },
  additionalFields: {
    telefone: texto,
    creci: texto,
    creciUf: texto,
    bio: texto,
    avisoWhatsappOptin: opcao,
    adminPlataforma: { type: 'boolean' as const, ...doServidor },
  },
};

export const authOrganizationSchema = {
  organization: {
    fields: { name: 'nome', createdAt: 'criadoEm' },
    additionalFields: {
      tipo: texto,
      nomeVitrine: texto,
      creciNumero: texto,
      creciUf: texto,
      creciTipo: texto,
      marcaDagua: opcao,
      regraLeads: texto,
      corretorVeCarteira: opcao,
      creciValidadoEm: { type: 'date' as const, ...doServidor },
      statusConta: { type: 'string' as const, ...doServidor },
      planoId: { type: 'string' as const, ...doServidor },
      beta: { type: 'boolean' as const, ...doServidor },
      testeTerminaEm: { type: 'date' as const, ...doServidor },
    },
  },
  member: {
    fields: { organizationId: 'orgId', role: 'papel', createdAt: 'criadoEm' },
    additionalFields: { ativo: opcao, rodizio: opcao },
  },
  invitation: {
    fields: {
      organizationId: 'orgId',
      role: 'papel',
      inviterId: 'convidadoPor',
      expiresAt: 'expiraEm',
      createdAt: 'criadoEm',
    },
  },
};
