// Regras do Imobiliary sobre o Better Auth: Turnstile, cadastro estrito, bloqueio por conta e
// as brechas do segundo fator (o plugin `twoFactor` só o exige na entrada por senha).
import type { Database } from '@imobiliary/db';
import { Email, ERRORS, PersonName } from '@imobiliary/shared/contracts';
import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthMiddleware, getSessionFromCtx } from 'better-auth/api';
import { deleteSessionCookie } from 'better-auth/cookies';
import { z } from 'zod';

import type { Captcha } from './captcha';
import { chaveDeLimite, consumirTentativa, limparTentativas } from './limites';
import { BLOQUEIO_SEGUNDOS, DESTINOS, TENTATIVAS_POR_CONTA } from './regras';

const COM_CAPTCHA = new Set([
  '/sign-in/email',
  '/sign-up/email',
  '/sign-in/magic-link',
  '/request-password-reset',
  '/send-verification-email',
]);

/** Entradas que criam sessão sem pedir o segundo fator. Método novo de entrada entra aqui. */
const SEM_SEGUNDO_FATOR = new Set([
  '/magic-link/verify',
  '/callback/:id',
  '/sign-in/social',
  '/verify-email',
]);

const CONFERE_CODIGO = new Set(['/two-factor/verify-totp', '/two-factor/verify-backup-code']);

/** Os demais campos do usuário são gravados por `profile.*` e pelo onboarding. */
const Cadastro = z.strictObject({
  name: PersonName,
  email: Email,
  password: z.string(),
  callbackURL: z.string().max(2048).optional(),
});

const em = (caminhos: Set<string>) => (ctx: { path?: string }) => caminhos.has(ctx.path ?? '');
const so = (caminho: string) => (ctx: { path?: string }) => ctx.path === caminho;

export interface DependenciasDaPolitica {
  db: Database;
  segredo: string;
  captcha: Captcha;
}

export const chaveDaConta = (email: string, segredo: string) =>
  chaveDeLimite('conta', email, segredo);

export function politicaDeEntrada({ db, segredo, captcha }: DependenciasDaPolitica) {
  const emailDe = (body: unknown) => {
    const email = (body as { email?: unknown } | undefined)?.email;
    return typeof email === 'string' ? email : undefined;
  };

  return {
    id: 'politica-de-entrada',
    hooks: {
      before: [
        {
          // As rotas do plugin de organizações não atendem o navegador: elas pulam os contratos,
          // as regras de papel e o RLS. Chamadas internas (`auth.api.*`) não têm requisição.
          matcher: (ctx: { path?: string }) => ctx.path?.startsWith('/organization/') === true,
          handler: createAuthMiddleware((ctx) => {
            if (ctx.request) throw new APIError('NOT_FOUND');
            return Promise.resolve();
          }),
        },
        {
          matcher: em(COM_CAPTCHA),
          handler: createAuthMiddleware(async (ctx) => {
            // Chamadas internas (`auth.api.*`) não têm requisição do navegador.
            if (!ctx.request) return;
            const token = ctx.request.headers.get('x-captcha-response');
            const ip = ctx.request.headers.get('cf-connecting-ip');
            if (!token || token.length > 2048 || !(await captcha.verificar(token, ip))) {
              throw new APIError('BAD_REQUEST', {
                code: 'CAPTCHA_INVALIDO',
                message: ERRORS.captcha_invalido.message,
              });
            }
          }),
        },
        {
          matcher: so('/sign-up/email'),
          handler: createAuthMiddleware((ctx) => {
            if (!Cadastro.safeParse(ctx.body).success) {
              throw new APIError('BAD_REQUEST', {
                code: 'VALIDACAO',
                message: ERRORS.validacao.message,
              });
            }
            return Promise.resolve();
          }),
        },
        {
          matcher: so('/sign-in/email'),
          handler: createAuthMiddleware(async (ctx) => {
            const email = emailDe(ctx.body);
            if (!email) return;
            const chave = await chaveDaConta(email, segredo);
            if (!(await consumirTentativa(db, chave, TENTATIVAS_POR_CONTA, BLOQUEIO_SEGUNDOS))) {
              throw new APIError('TOO_MANY_REQUESTS', {
                code: 'CONTA_BLOQUEADA',
                message: ERRORS.limite_excedido.message,
              });
            }
          }),
        },
        {
          matcher: so('/two-factor/disable'),
          handler: createAuthMiddleware(async (ctx) => {
            const sessao = await getSessionFromCtx(ctx);
            if (sessao?.user.adminPlataforma) {
              throw new APIError('FORBIDDEN', {
                code: 'ADMIN_EXIGE_2FA',
                message: 'A verificação em duas etapas é obrigatória nesta conta',
              });
            }
          }),
        },
        {
          // "Confiar neste aparelho" pularia o segundo fator por 30 dias.
          matcher: em(CONFERE_CODIGO),
          handler: createAuthMiddleware((ctx) => {
            if ((ctx.body as { trustDevice?: unknown } | undefined)?.trustDevice) {
              throw new APIError('BAD_REQUEST', {
                code: 'VALIDACAO',
                message: ERRORS.validacao.message,
              });
            }
            return Promise.resolve();
          }),
        },
      ],
      after: [
        {
          matcher: so('/sign-in/email'),
          handler: createAuthMiddleware(async (ctx) => {
            const email = emailDe(ctx.body);
            const erro = ctx.context.returned instanceof APIError ? ctx.context.returned : null;
            // Senha certa zera a contagem, mesmo com o e-mail ainda por confirmar.
            if (email && (!erro || erro.body?.code === 'EMAIL_NOT_VERIFIED')) {
              await limparTentativas(db, await chaveDaConta(email, segredo));
            }
          }),
        },
        {
          matcher: em(SEM_SEGUNDO_FATOR),
          handler: createAuthMiddleware(async (ctx) => {
            const nova = ctx.context.newSession;
            if (!nova?.user.twoFactorEnabled) return;
            deleteSessionCookie(ctx, true);
            await ctx.context.internalAdapter.deleteSession(nova.session.token);
            ctx.context.setNewSession(null);
            if (ctx.path === '/sign-in/social') {
              throw new APIError('FORBIDDEN', {
                code: 'SEGUNDO_FATOR_NECESSARIO',
                message: 'Entre com e-mail, senha e código',
              });
            }
            throw ctx.redirect(new URL(DESTINOS.segundoFator, ctx.context.baseURL).toString());
          }),
        },
        {
          // Ao ativar o TOTP, caem as sessões abertas antes dele.
          matcher: so('/two-factor/verify-totp'),
          handler: createAuthMiddleware(async (ctx) => {
            const anterior = ctx.context.session;
            const nova = ctx.context.newSession;
            if (!anterior || anterior.user.twoFactorEnabled || !nova?.user.twoFactorEnabled) return;
            const sessoes = await ctx.context.internalAdapter.listSessions(nova.user.id);
            const outras = sessoes.map((s) => s.token).filter((t) => t !== nova.session.token);
            if (outras.length > 0) await ctx.context.internalAdapter.deleteSessions(outras);
          }),
        },
      ],
    },
  } satisfies BetterAuthPlugin;
}
