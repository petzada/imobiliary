// Better Auth (D11) sobre o esquema do `@imobiliary/db`. Sem APIs do Worker: os testes montam a
// mesma configuração.
import {
  authOrganizationSchema,
  authSchema,
  authUserOptions,
  user,
  type Database,
} from '@imobiliary/db';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { magicLink, organization, twoFactor } from 'better-auth/plugins';
import { adminAc, memberAc, ownerAc } from 'better-auth/plugins/organization/access';
import { tanstackStartCookies } from 'better-auth/tanstack-start';
import { eq } from 'drizzle-orm';

import { organizacoesDoUsuario } from '../org/vinculos';
import type { Captcha } from './captcha';
import { modelos, type Email, type Mailer } from './email';
import { chaveDeLimite, consumirTentativa, limparTentativas } from './limites';
import { chaveDaConta, politicaDeEntrada } from './politica';
import { DESTINOS, EMAILS_POR_HORA, SENHA_MINIMA, SESSAO_SEGUNDOS } from './regras';

export interface DependenciasAuth {
  db: Database;
  segredo: string;
  baseURL: string;
  mailer: Mailer;
  captcha: Captcha;
  /** Sem credenciais, a entrada pelo Google fica desligada. */
  google?: { clientId: string; clientSecret: string } | undefined;
  /**
   * Leva os e-mails para depois da resposta (`waitUntil` no Worker). Sem isto, o envio é
   * aguardado: o tempo e o resultado da resposta diriam se a conta existe.
   */
  emSegundoPlano?: ((tarefa: Promise<unknown>) => void) | undefined;
}

const HORA = 60 * 60;
const semEmail = (texto: string) => texto.replace(/[^\s@<>()"']+@[^\s@<>()"']+/g, '[e-mail]');

const comDestino = (link: string, destino: string) => {
  const url = new URL(link);
  url.searchParams.set('callbackURL', destino);
  return url.toString();
};

export function criarAuth({
  db,
  segredo,
  baseURL,
  mailer,
  captcha,
  google,
  emSegundoPlano,
}: DependenciasAuth) {
  // Acima do limite o e-mail é descartado em silêncio: a resposta não revela se a conta existe.
  const entregar = async (email: Email) => {
    const chave = await chaveDeLimite('envio', email.para, segredo);
    if (await consumirTentativa(db, chave, EMAILS_POR_HORA, HORA)) await mailer.enviar(email);
  };
  // Só conta existente recebe e-mail: o envio (e a falha dele) fica fora da resposta.
  const agendar = (trabalho: () => Promise<void>): Promise<void> => {
    if (!emSegundoPlano) return trabalho();
    emSegundoPlano(
      trabalho().catch((erro: unknown) => {
        console.error(
          `[auth] envio de e-mail falhou: ${erro instanceof Error ? erro.name : 'erro'}`,
        );
      }),
    );
    return Promise.resolve();
  };
  const enviar = (email: Email) => agendar(() => entregar(email));

  return betterAuth({
    appName: 'Imobiliary',
    baseURL,
    secret: segredo,
    database: drizzleAdapter(db, { provider: 'pg', schema: authSchema }),
    telemetry: { enabled: false },
    // Mensagens sem dado pessoal; os objetos extras (consultas, e-mails) são descartados.
    logger: {
      level: 'error',
      log: (_nivel, mensagem) => console.error(`[auth] ${semEmail(String(mensagem))}`),
    },
    onAPIError: {
      onError: (erro) => {
        console.error(`[auth] ${erro instanceof Error ? erro.name : 'erro'}`);
      },
    },
    user: authUserOptions,
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: SENHA_MINIMA,
      resetPasswordTokenExpiresIn: HORA,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user: dono, url }) =>
        enviar(modelos.novaSenha(dono.email, comDestino(url, DESTINOS.novaSenha))),
      // Quem redefiniu a senha provou que controla o e-mail e sai do bloqueio.
      onPasswordReset: async ({ user: dono }) => {
        await db.update(user).set({ emailVerificado: true }).where(eq(user.id, dono.id));
        await limparTentativas(db, await chaveDaConta(dono.email, segredo));
      },
      onExistingUserSignUp: ({ user: dono }) =>
        enviar(modelos.contaExistente(dono.email, new URL('/entrar', baseURL).toString())),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: false,
      expiresIn: HORA,
      sendVerificationEmail: ({ user: dono, url }) =>
        enviar(modelos.verificacao(dono.email, comDestino(url, DESTINOS.verificado))),
    },
    socialProviders: google ? { google: { ...google, prompt: 'select_account' } } : {},
    account: { encryptOAuthTokens: true },
    session: { expiresIn: SESSAO_SEGUNDOS, updateAge: 60 * 60 * 24 },
    verification: { storeIdentifier: 'hashed' },
    // Sessão nova já nasce numa organização da pessoa, se houver (E09-02).
    databaseHooks: {
      session: {
        create: {
          before: async (nova) => {
            const [primeira] = await organizacoesDoUsuario(db, nova.userId);
            return { data: { ...nova, activeOrganizationId: primeira?.id ?? null } };
          },
        },
      },
    },
    // Por IP, no banco: os Workers não guardam estado em memória.
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 10,
      max: 100,
      customRules: {
        '/sign-in/email': { window: 60, max: 10 },
        // A maior janela também define por quanto tempo as linhas de `rate_limit` vivem.
        '/sign-up/email': { window: HORA, max: 20 },
      },
    },
    advanced: {
      cookiePrefix: 'imobiliary',
      // Explícito: o padrão desliga a conferência de origem quando `NODE_ENV` é de teste.
      disableOriginCheck: false,
      disableCSRFCheck: false,
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
    },
    // O perfil é gravado por `profile.*` (E09-04), com os contratos.
    disabledPaths: ['/update-user'],
    plugins: [
      twoFactor({ issuer: 'Imobiliary' }),
      magicLink({
        expiresIn: 10 * 60,
        storeToken: 'hashed',
        disableSignUp: true,
        // Endereço sem conta não recebe nada; a resposta é a mesma.
        sendMagicLink: ({ email, url }) =>
          agendar(async () => {
            const [dono] = await db
              .select({ id: user.id })
              .from(user)
              .where(eq(user.email, email.toLowerCase()));
            if (dono) await entregar(modelos.linkDeEntrada(email, url));
          }),
      }),
      // Só pelo servidor (a política recusa `/organization/*` por HTTP): quem cria e troca são as
      // funções de `server/org`. Convites são da E12-01.
      organization({
        schema: authOrganizationSchema,
        roles: { owner: ownerAc, admin: adminAc, corretor: memberAc },
        disableOrganizationDeletion: true,
      }),
      politicaDeEntrada({ db, segredo, captcha }),
      // Precisa ser o último: repassa os cookies das server functions.
      tanstackStartCookies(),
    ],
  });
}

export type Auth = ReturnType<typeof criarAuth>;
