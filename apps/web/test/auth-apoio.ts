// Um "navegador" mínimo sobre o `auth.handler`: cookies, origem, IP e Turnstile falso.
import { randomBytes } from 'node:crypto';

import type { Database } from '@imobiliary/db';

import { criarAuth, type Auth } from '../src/server/auth/auth';
import { captchaFalso } from '../src/server/auth/captcha';
import type { Email } from '../src/server/auth/email';

export const BASE = 'http://localhost:3000';
// Geradas na hora: não há credencial no repositório.
export const novaSenhaAleatoria = () => randomBytes(18).toString('base64url');

export function montarAuth(db: Database, extra: { google?: boolean; segredo?: string } = {}) {
  const caixa: Email[] = [];
  const auth = criarAuth({
    db,
    segredo: extra.segredo ?? randomBytes(32).toString('base64url'),
    baseURL: BASE,
    captcha: captchaFalso,
    mailer: {
      enviar: (email) => {
        caixa.push(email);
        return Promise.resolve();
      },
    },
    ...(extra.google && {
      google: { clientId: 'cliente-falso', clientSecret: novaSenhaAleatoria() },
    }),
  });
  const ultimo = (para: string, assunto: string) => {
    const email = caixa.findLast((e) => e.para === para && e.assunto === assunto);
    if (!email) throw new Error(`Nenhum e-mail "${assunto}"`);
    return email;
  };
  return { auth, caixa, ultimo };
}

let proximoIp = 0;

export function navegador(auth: Auth) {
  const cookies = new Map<string, string>();
  const ip = `198.51.100.${++proximoIp}`;

  async function pedir(caminho: string, corpo?: unknown, cabecalhos: Record<string, string> = {}) {
    const url = caminho.startsWith('http') ? caminho : `${BASE}/api/auth${caminho}`;
    const headers = new Headers({
      origin: BASE,
      'cf-connecting-ip': ip,
      'x-captcha-response': 'ok',
      ...cabecalhos,
    });
    if (cookies.size > 0) headers.set('cookie', cabecalhoCookie());
    if (corpo !== undefined) headers.set('content-type', 'application/json');
    const resposta = await auth.handler(
      new Request(url, {
        method: corpo === undefined ? 'GET' : 'POST',
        headers,
        ...(corpo !== undefined && { body: JSON.stringify(corpo) }),
      }),
    );
    for (const linha of resposta.headers.getSetCookie()) {
      const [par = '', ...atributos] = linha.split(';');
      const corte = par.indexOf('=');
      const nome = par.slice(0, corte);
      const valor = par.slice(corte + 1);
      if (!valor || atributos.some((a) => /^\s*max-age=0$/i.test(a))) cookies.delete(nome);
      else cookies.set(nome, valor);
    }
    const texto = await resposta.text();
    return {
      status: resposta.status,
      destino: resposta.headers.get('location'),
      corpo: (texto.startsWith('{') ? JSON.parse(texto) : null) as Record<string, unknown> | null,
    };
  }
  const cabecalhoCookie = () => [...cookies].map(([n, v]) => `${n}=${v}`).join('; ');

  return {
    pedir,
    headers: () => new Headers({ cookie: cabecalhoCookie() }),
    entrar: (email: string, password: string) => pedir('/sign-in/email', { email, password }),
    sessao: async () => (await pedir('/get-session')).corpo,
  };
}

export type Navegador = ReturnType<typeof navegador>;

/** Cadastra, confirma o e-mail e entra. */
export async function contaLogada(
  ambiente: ReturnType<typeof montarAuth>,
  email: string,
  nome = 'Pessoa Teste',
) {
  const senha = novaSenhaAleatoria();
  const nav = navegador(ambiente.auth);
  await nav.pedir('/sign-up/email', { name: nome, email, password: senha });
  await nav.pedir(ambiente.ultimo(email, 'Confirme seu e-mail').link);
  const entrada = await nav.entrar(email, senha);
  if (entrada.status !== 200) throw new Error(`Entrada respondeu ${entrada.status}`);
  const { user } = (await nav.sessao()) as { user: { id: string } };
  return { nav, senha, email, userId: user.id };
}
