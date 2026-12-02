// Convites da imobiliária (E12-01, RF-70): o gestor convida por e-mail (`notify.send`), a pessoa
// aceita com o link, que vale 7 dias e uma vez só. Sem APIs do Worker: os testes rodam este código.
import { randomBytes } from 'node:crypto';

import { invitation, membership, organization, user, withOrg, type Database } from '@imobiliary/db';
import { log } from '@imobiliary/observability';
import {
  ApiException,
  INVITATION_DAYS,
  parseInput,
  queueMessage,
  type FnOutput,
  type FnParsed,
  type QueueMessage,
} from '@imobiliary/shared/contracts';
import { APIError } from 'better-auth/api';
import { and, count, eq, gt, sql } from 'drizzle-orm';

import type { Auth } from '../auth/auth';
import { lerSessao } from '../auth/sessao';
import type { ContextoMembro, ContextoUsuario } from '../org/acesso';
import { avisarCobranca, type CobrancaDeAssentos } from './cobranca';
import { ConsultaDeConvite } from './entradas';
import { travarEquipe } from './trava';

/** Cada convite manda um e-mail a um endereço qualquer: há um teto por organização. */
export const CONVITES_POR_DIA = 50;
const DIA = 24 * 60 * 60 * 1000;

export type MensagemDeAviso = Extract<QueueMessage, { tipo: 'notify.send' }>;
export type PublicarAviso = (mensagem: MensagemDeAviso) => Promise<unknown>;

const encerrada = (status: string) => status === 'suspensa' || status === 'cancelada';
const doEmail = (coluna: typeof user.email | typeof invitation.email, email: string) =>
  sql`lower(${coluna}) = ${email}`;

/** Convidar de novo o mesmo e-mail troca o link: só o último vale. */
export async function convidar(
  contexto: ContextoMembro,
  { email: digitado, papel }: FnParsed<'team.invite'>,
  publicar: PublicarAviso,
  agora = new Date(),
): Promise<FnOutput<'team.invite'>> {
  const { orgId, userId, statusConta, noBanco } = contexto;
  if (encerrada(statusConta)) throw new ApiException('conta_inativa');
  const email = digitado.toLowerCase();

  const convite = await noBanco(async (tx) => {
    await travarEquipe(tx, orgId);
    const [org] = await tx.select({ tipo: organization.tipo }).from(organization);
    if (org?.tipo !== 'imobiliaria') {
      throw new ApiException('sem_permissao', 'Convites são só para imobiliárias');
    }
    const [naEquipe] = await tx
      .select({ id: membership.id })
      .from(membership)
      .innerJoin(user, eq(user.id, membership.userId))
      .where(and(eq(membership.ativo, true), doEmail(user.email, email)));
    if (naEquipe) {
      throw new ApiException('conflito', 'Essa pessoa já está na equipe', [
        { campo: 'email', mensagem: 'Essa pessoa já está na equipe' },
      ]);
    }
    const [recentes] = await tx
      .select({ total: count() })
      .from(invitation)
      .where(gt(invitation.criadoEm, new Date(agora.getTime() - DIA)));
    if (recentes!.total >= CONVITES_POR_DIA) {
      throw new ApiException('limite_excedido', 'Limite de convites do dia. Tente amanhã');
    }
    await tx
      .update(invitation)
      .set({ status: 'canceled' })
      .where(and(eq(invitation.status, 'pending'), doEmail(invitation.email, email)));
    const [novo] = await tx
      .insert(invitation)
      .values({
        orgId,
        email,
        papel,
        token: randomBytes(32).toString('base64url'),
        convidadoPor: userId,
        criadoEm: agora,
        expiraEm: new Date(agora.getTime() + INVITATION_DAYS * DIA),
      })
      .returning();
    return novo!;
  });

  try {
    await publicar(
      queueMessage(
        'notify.send',
        {
          destinatario: { tipo: 'convidado', orgId, invitationId: convite.id },
          aviso: { modelo: 'convite_equipe', invitationId: convite.id },
        },
        { id: `convite-${convite.id}`, ocorridoEm: agora.toISOString() },
      ),
    );
  } catch (erro) {
    log.error({
      outcome: 'convite-sem-aviso',
      org_id: orgId,
      error: erro instanceof Error ? erro.name : typeof erro,
    });
    // Convite que não saiu não fica na lista como enviado.
    await noBanco((tx) =>
      tx.update(invitation).set({ status: 'canceled' }).where(eq(invitation.id, convite.id)),
    );
    throw new ApiException('servico_indisponivel');
  }

  return {
    id: convite.id,
    email,
    papel: convite.papel,
    status: convite.status,
    expiraEm: convite.expiraEm.toISOString(),
  };
}

export interface AmbienteDoConvite {
  auth: Auth;
  /** Login do papel `imobiliary_auth`: o convidado ainda não é de nenhuma organização. */
  authDb: Database;
  db: Database;
  headers: Headers;
}

/** O convite ainda aberto deste token, com a organização; `null` se usado, trocado ou falso. */
async function conviteAberto(authDb: Database, token: string) {
  const [linha] = await authDb
    .select({
      id: invitation.id,
      orgId: invitation.orgId,
      email: invitation.email,
      expiraEm: invitation.expiraEm,
      nome: organization.nome,
      nomeVitrine: organization.nomeVitrine,
      tipo: organization.tipo,
      statusConta: organization.statusConta,
    })
    .from(invitation)
    .innerJoin(organization, eq(organization.id, invitation.orgId))
    .where(and(eq(invitation.token, token), eq(invitation.status, 'pending')));
  if (!linha || linha.tipo !== 'imobiliaria' || encerrada(linha.statusConta)) return null;
  return linha;
}

const conta = async (authDb: Database, userId: string) =>
  (await authDb.select().from(user).where(eq(user.id, userId)))[0];

const mascarar = (email: string) => email.replace(/^(.)[^@]*/, '$1***');

export type ConviteVisto =
  | { situacao: 'invalido' | 'vencido' }
  | {
      situacao: 'valido';
      organizacao: string;
      /** Mascarado: o link pode ter sido repassado. */
      email: string;
      /** `null` sem sessão. */
      conta: { confere: boolean; creci: string; creciUf: string } | null;
    };

/** O que a tela do link mostra, com ou sem sessão. Quem tem o token recebeu o convite. */
export async function verConvite(
  { auth, authDb, headers }: Omit<AmbienteDoConvite, 'db'>,
  data: unknown,
  agora = new Date(),
): Promise<ConviteVisto> {
  const { token } = parseInput(ConsultaDeConvite, data);
  const convite = await conviteAberto(authDb, token);
  if (!convite) return { situacao: 'invalido' };
  if (convite.expiraEm <= agora) return { situacao: 'vencido' };
  const sessao = await lerSessao(auth, headers);
  const dono = sessao && (await conta(authDb, sessao.userId));
  return {
    situacao: 'valido',
    organizacao: convite.nomeVitrine ?? convite.nome,
    email: mascarar(convite.email),
    conta: dono
      ? {
          confere: dono.email.toLowerCase() === convite.email.toLowerCase(),
          creci: dono.creci ?? '',
          creciUf: dono.creciUf ?? '',
        }
      : null,
  };
}

const usado = () => new ApiException('nao_encontrado', 'Convite inválido ou já usado');

/**
 * O vínculo nasce pelo Better Auth, que marca o convite como usado de forma atômica: dois aceites
 * ao mesmo tempo criam um vínculo só. Quem aceita informa o CRECI-F, gravado antes do vínculo.
 */
export async function aceitarConvite(
  { auth, authDb, db, headers }: AmbienteDoConvite,
  { userId, noBanco }: ContextoUsuario,
  { token, creci }: FnParsed<'team.accept'>,
  cobranca: CobrancaDeAssentos,
  agora = new Date(),
): Promise<FnOutput<'team.accept'>> {
  const convite = await conviteAberto(authDb, token);
  if (!convite) throw usado();
  if (convite.expiraEm <= agora) {
    throw new ApiException('link_expirado', 'Convite vencido. Peça um novo à imobiliária');
  }
  const dono = await conta(authDb, userId);
  if (dono?.email.toLowerCase() !== convite.email.toLowerCase()) {
    throw new ApiException('sem_permissao', 'Entre com o e-mail que recebeu o convite');
  }
  if (!dono.emailVerificado) {
    throw new ApiException('sem_permissao', 'Confirme seu e-mail antes de aceitar');
  }
  const { orgId } = convite;
  const daPessoa = and(eq(membership.orgId, orgId), eq(membership.userId, userId));
  const [anterior] = await authDb.select().from(membership).where(daPessoa);
  if (anterior?.ativo) throw new ApiException('conflito', 'Você já faz parte desta equipe');

  await noBanco((tx) =>
    tx.update(user).set({ creci: creci.numero, creciUf: creci.uf }).where(eq(user.id, userId)),
  );
  // Quem saiu e voltou: o Better Auth não aceita enquanto existir o vínculo desativado.
  await authDb.delete(membership).where(and(daPessoa, eq(membership.ativo, false)));
  try {
    await auth.api.acceptInvitation({ headers, body: { invitationId: convite.id } });
  } catch (erro) {
    if (erro instanceof APIError && erro.status === 'BAD_REQUEST') throw usado();
    throw erro;
  }

  // Já é membro: dá para ler a própria organização, com o RLS.
  const naOrganizacao: ContextoMembro['noBanco'] = (run) => withOrg(db, { orgId, userId }, run);
  const vinculo = await naOrganizacao(async (tx) => {
    const [linha] = await tx.select().from(membership).where(daPessoa);
    return linha!;
  });
  await avisarCobranca(cobranca, orgId, naOrganizacao);
  return {
    orgId,
    userId,
    papel: vinculo.papel,
    ativo: vinculo.ativo,
    rodizio: vinculo.rodizio,
  };
}
