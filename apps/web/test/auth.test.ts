// Fluxos de entrada, recuperação, bloqueio e 2FA sobre um banco temporário (E09-01).
import { account, rateLimit, session, user } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { eq, like } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { exigirAdminPlataforma, exigirSessao, lerSessao } from '../src/server/auth/sessao';
import { BASE, montarAuth, navegador, novaSenhaAleatoria } from './auth-apoio';
import { codigoTotp } from './totp';

// Banco remoto e scrypt: folga para máquina carregada.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 180_000 });

const registros: string[] = [];
for (const nivel of ['log', 'info', 'warn', 'error'] as const) {
  vi.spyOn(console, nivel).mockImplementation((...partes) => {
    registros.push(partes.map(String).join(' '));
  });
}

let database: TestDatabase;
/** O Better Auth conecta com o papel próprio; o dono (`database`) só prepara e confere. */
let login: Awaited<ReturnType<typeof connectAs>>;
let ambiente: ReturnType<typeof montarAuth>;
beforeAll(async () => {
  database = await createTestDatabase();
  login = await connectAs(database.url, 'auth');
  ambiente = montarAuth(login.db);
});
afterAll(async () => {
  await login?.close();
  await database?.drop();
});
afterEach(() => vi.unstubAllGlobals());

const donoDe = async (email: string) => {
  const [dono] = await database.db.select().from(user).where(eq(user.email, email));
  return dono!;
};
const sessoesDe = async (email: string) =>
  database.db
    .select()
    .from(session)
    .where(eq(session.userId, (await donoDe(email)).id));

/** Cadastra e confirma o e-mail; devolve um navegador ainda sem sessão. */
async function contaPronta(email: string) {
  const { auth, ultimo } = ambiente;
  const senha = novaSenhaAleatoria();
  const nav = navegador(auth);
  const cadastro = await nav.pedir('/sign-up/email', {
    name: 'Pessoa Teste',
    email,
    password: senha,
  });
  expect(cadastro.status).toBe(200);
  await nav.pedir(ultimo(email, 'Confirme seu e-mail').link);
  return { nav, senha, email };
}

/** Entra e ativa o TOTP; devolve o segredo do "aplicativo". */
async function comDoisFatores(email: string) {
  const conta = await contaPronta(email);
  await conta.nav.entrar(email, conta.senha);
  const ativacao = await conta.nav.pedir('/two-factor/enable', { password: conta.senha });
  const segredo = new URL(String(ativacao.corpo!.totpURI)).searchParams.get('secret')!;
  const codigos = ativacao.corpo!.backupCodes as string[];
  const confirmado = await conta.nav.pedir('/two-factor/verify-totp', {
    code: codigoTotp(segredo),
  });
  expect(confirmado.status).toBe(200);
  return { ...conta, segredo, codigos };
}

describe('cadastro, verificação e entrada', () => {
  it('só entra depois de confirmar o e-mail e grava a sessão com expiração', async () => {
    const { auth, ultimo } = ambiente;
    const email = 'ana@exemplo.test';
    const senha = novaSenhaAleatoria();
    const nav = navegador(auth);

    await nav.pedir('/sign-up/email', { name: 'Ana Teste', email, password: senha });
    expect(await nav.sessao()).toBeNull();
    const antes = await nav.entrar(email, senha);
    expect(antes).toMatchObject({ status: 403, corpo: { code: 'EMAIL_NOT_VERIFIED' } });

    const confirmacao = await nav.pedir(ultimo(email, 'Confirme seu e-mail').link);
    expect(confirmacao.destino).toBe('/verificar-email?confirmado=1');
    expect(await nav.sessao()).toBeNull();

    expect((await nav.entrar(email, senha)).status).toBe(200);
    expect(await nav.sessao()).toMatchObject({ user: { email } });
    const [aberta] = await sessoesDe(email);
    const dias = (aberta!.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(6.9);
    expect(dias).toBeLessThanOrEqual(7);

    await database.db
      .update(session)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(session.id, aberta!.id));
    expect(await nav.sessao()).toBeNull();
  });

  it('guarda a senha com hash e sai da sessão', async () => {
    const { nav, senha, email } = await contaPronta('bia@exemplo.test');
    await nav.entrar(email, senha);
    const [credencial] = await database.db
      .select()
      .from(account)
      .where(eq(account.userId, (await donoDe(email)).id));
    expect(credencial!.password).toBeTruthy();
    expect(credencial!.password).not.toContain(senha);
    await nav.pedir('/sign-out', {});
    expect(await nav.sessao()).toBeNull();
    expect(await sessoesDe(email)).toHaveLength(0);
  });

  it('não revela e-mail já cadastrado; avisa o dono', async () => {
    const { email } = await contaPronta('caio@exemplo.test');
    const intruso = navegador(ambiente.auth);
    const resposta = await intruso.pedir('/sign-up/email', {
      name: 'Outra Pessoa',
      email,
      password: novaSenhaAleatoria(),
    });
    expect(resposta).toMatchObject({ status: 200, corpo: { token: null } });
    expect(ambiente.ultimo(email, 'Você já tem uma conta').link).toBe(`${BASE}/entrar`);
    expect((await donoDe(email)).nome).toBe('Pessoa Teste');
  });

  it('recusa campo extra, senha curta e perfil pelo Better Auth', async () => {
    const { pedir } = navegador(ambiente.auth);
    const base = { name: 'Davi Teste', email: 'davi@exemplo.test' };
    const extra = await pedir('/sign-up/email', {
      ...base,
      password: novaSenhaAleatoria(),
      adminPlataforma: true,
    });
    expect(extra).toMatchObject({ status: 400, corpo: { code: 'VALIDACAO' } });
    const curta = await pedir('/sign-up/email', { ...base, password: 'curta' });
    expect(curta).toMatchObject({ status: 400, corpo: { code: 'PASSWORD_TOO_SHORT' } });
    expect((await pedir('/update-user', { name: 'X' })).status).toBe(404);
  });

  it('exige o Turnstile nos formulários', async () => {
    const { pedir } = navegador(ambiente.auth);
    const corpo = { email: 'eva@exemplo.test', password: novaSenhaAleatoria() };
    for (const caminho of ['/sign-in/email', '/request-password-reset', '/sign-in/magic-link']) {
      const resposta = await pedir(caminho, corpo, { 'x-captcha-response': 'recusar' });
      expect(resposta, caminho).toMatchObject({ status: 400, corpo: { code: 'CAPTCHA_INVALIDO' } });
    }
    const semToken = await pedir(
      '/sign-up/email',
      { name: 'Eva Teste', ...corpo },
      { 'x-captcha-response': '' },
    );
    expect(semToken.corpo).toMatchObject({ code: 'CAPTCHA_INVALIDO' });
  });
});

describe('link por e-mail', () => {
  it('entra uma única vez e não escreve para quem não tem conta', async () => {
    const { auth, caixa, ultimo } = ambiente;
    const { email } = await contaPronta('fabio@exemplo.test');
    const nav = navegador(auth);
    const pedido = { email, callbackURL: '/painel', errorCallbackURL: '/entrar?erro=link' };
    await nav.pedir('/sign-in/magic-link', pedido);
    const { link } = ultimo(email, 'Entre na conta');
    expect((await nav.pedir(link)).destino).toBe(`${BASE}/painel`);
    expect(await nav.sessao()).toMatchObject({ user: { email } });

    const outro = navegador(auth);
    expect((await outro.pedir(link)).destino).toContain('/entrar?erro=link');
    expect(await outro.sessao()).toBeNull();

    const enviados = caixa.length;
    const resposta = await navegador(auth).pedir('/sign-in/magic-link', {
      email: 'ninguem@exemplo.test',
    });
    expect(resposta).toMatchObject({ status: 200, corpo: { status: true } });
    expect(caixa).toHaveLength(enviados);
  });

  it('recusa destino em outro site', async () => {
    const resposta = await navegador(ambiente.auth).pedir('/sign-in/magic-link', {
      email: 'fabio@exemplo.test',
      callbackURL: 'https://golpe.example/',
    });
    expect(resposta.status).toBe(403);
  });
});

describe('recuperação de senha', () => {
  it('troca a senha, derruba as sessões e o link não vale duas vezes', async () => {
    const { auth, caixa, ultimo } = ambiente;
    const { nav, senha, email } = await contaPronta('gil@exemplo.test');
    await nav.entrar(email, senha);

    const outro = navegador(auth);
    const pedido = await outro.pedir('/request-password-reset', {
      email,
      redirectTo: '/nova-senha',
    });
    expect(pedido.status).toBe(200);
    const aberto = await outro.pedir(ultimo(email, 'Crie uma nova senha').link);
    const destino = new URL(aberto.destino!, BASE);
    expect(destino.pathname).toBe('/nova-senha');
    const token = destino.searchParams.get('token')!;

    const nova = novaSenhaAleatoria();
    expect((await outro.pedir('/reset-password', { token, newPassword: nova })).status).toBe(200);
    expect(await nav.sessao()).toBeNull();
    expect((await outro.entrar(email, senha)).status).toBe(401);
    expect((await outro.entrar(email, nova)).status).toBe(200);
    const repetido = await outro.pedir('/reset-password', { token, newPassword: nova });
    expect(repetido.corpo).toMatchObject({ code: 'INVALID_TOKEN' });

    const enviados = caixa.length;
    const desconhecido = await navegador(auth).pedir('/request-password-reset', {
      email: 'ninguem@exemplo.test',
    });
    expect(desconhecido.status).toBe(200);
    expect(caixa).toHaveLength(enviados);
  });

  it('limita os e-mails enviados a um mesmo endereço', async () => {
    const { auth, caixa } = ambiente;
    const { email } = await contaPronta('hugo@exemplo.test');
    for (let i = 0; i < 8; i++) {
      // Um IP por pedido: o limite que conta aqui é o do endereço.
      await navegador(auth).pedir('/request-password-reset', { email });
    }
    expect(caixa.filter((e) => e.para === email)).toHaveLength(5);
  });
});

describe('bloqueio por tentativas', () => {
  it('bloqueia a conta após 5 senhas erradas, mesmo de IPs diferentes', async () => {
    const { auth, ultimo } = ambiente;
    const { senha, email } = await contaPronta('iara@exemplo.test');
    for (let i = 0; i < 5; i++) {
      expect((await navegador(auth).entrar(email, 'senha-errada-x')).status).toBe(401);
    }
    const bloqueado = await navegador(auth).entrar(email.toUpperCase(), senha);
    expect(bloqueado).toMatchObject({ status: 429, corpo: { code: 'CONTA_BLOQUEADA' } });

    // A chave não guarda o e-mail.
    const linhas = await database.db.select().from(rateLimit).where(like(rateLimit.key, 'conta:%'));
    expect(linhas.some((l) => l.key.includes('iara'))).toBe(false);

    // Redefinir a senha libera na hora.
    const nav = navegador(auth);
    await nav.pedir('/request-password-reset', { email, redirectTo: '/nova-senha' });
    const aberto = await nav.pedir(ultimo(email, 'Crie uma nova senha').link);
    const token = new URL(aberto.destino!, BASE).searchParams.get('token')!;
    const nova = novaSenhaAleatoria();
    await nav.pedir('/reset-password', { token, newPassword: nova });
    expect((await nav.entrar(email, nova)).status).toBe(200);
  });

  it('libera depois de 15 minutos, e insistir não prolonga', async () => {
    const { auth } = ambiente;
    const { senha, email } = await contaPronta('joao@exemplo.test');
    for (let i = 0; i < 7; i++) await navegador(auth).entrar(email, 'senha-errada-x');
    const depois = Date.now() + 15 * 60_000 + 1000;
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(depois);
      expect((await navegador(auth).entrar(email, senha)).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it('zera a contagem quando a senha está certa', async () => {
    const { auth } = ambiente;
    const { senha, email } = await contaPronta('katia@exemplo.test');
    for (let rodada = 0; rodada < 2; rodada++) {
      for (let i = 0; i < 4; i++) await navegador(auth).entrar(email, 'senha-errada-x');
      expect((await navegador(auth).entrar(email, senha)).status).toBe(200);
    }
  });

  it('limita por IP, com o contador no banco', async () => {
    const nav = navegador(ambiente.auth);
    const status: number[] = [];
    for (let i = 0; i < 11; i++) {
      status.push((await nav.entrar(`ip${i}@exemplo.test`, 'senha-errada-x')).status);
    }
    expect(status.slice(0, 10)).toEqual(Array(10).fill(401));
    expect(status[10]).toBe(429);
    const linhas = await database.db
      .select()
      .from(rateLimit)
      .where(like(rateLimit.key, '%/sign-in/email'));
    expect(linhas.some((l) => l.count === 10)).toBe(true);
  });
});

describe('verificação em duas etapas', () => {
  it('pede o código na entrada e aceita código reserva uma vez', async () => {
    const { auth } = ambiente;
    const { email, senha, segredo, codigos } = await comDoisFatores('lia@exemplo.test');

    const nav = navegador(auth);
    const entrada = await nav.entrar(email, senha);
    expect(entrada.corpo).toMatchObject({ twoFactorRedirect: true });
    expect(await nav.sessao()).toBeNull();
    const errado = await nav.pedir('/two-factor/verify-totp', { code: '000000' });
    expect(errado.corpo).toMatchObject({ code: 'INVALID_CODE' });
    const confiar = await nav.pedir('/two-factor/verify-totp', {
      code: codigoTotp(segredo),
      trustDevice: true,
    });
    expect(confiar.corpo).toMatchObject({ code: 'VALIDACAO' });
    expect((await nav.pedir('/two-factor/verify-totp', { code: codigoTotp(segredo) })).status).toBe(
      200,
    );
    expect(await nav.sessao()).toMatchObject({ user: { email } });

    for (const esperado of [200, 401]) {
      const reserva = navegador(auth);
      await reserva.entrar(email, senha);
      const resposta = await reserva.pedir('/two-factor/verify-backup-code', { code: codigos[0] });
      expect(resposta.status).toBe(esperado);
    }
  });

  it('derruba as sessões abertas antes da ativação', async () => {
    const { auth } = ambiente;
    const conta = await contaPronta('mara@exemplo.test');
    const antiga = navegador(auth);
    await antiga.entrar(conta.email, conta.senha);
    await conta.nav.entrar(conta.email, conta.senha);
    const ativacao = await conta.nav.pedir('/two-factor/enable', { password: conta.senha });
    const segredo = new URL(String(ativacao.corpo!.totpURI)).searchParams.get('secret')!;
    await conta.nav.pedir('/two-factor/verify-totp', { code: codigoTotp(segredo) });
    expect(await antiga.sessao()).toBeNull();
    expect(await conta.nav.sessao()).toMatchObject({ user: { twoFactorEnabled: true } });
    expect(await sessoesDe(conta.email)).toHaveLength(1);
  });

  it('o link por e-mail não pula o segundo fator', async () => {
    const { auth, ultimo } = ambiente;
    const { email } = await comDoisFatores('nina@exemplo.test');
    const antes = await sessoesDe(email);
    const nav = navegador(auth);
    await nav.pedir('/sign-in/magic-link', { email, callbackURL: '/painel' });
    const resposta = await nav.pedir(ultimo(email, 'Entre na conta').link);
    expect(resposta.destino).toBe(`${BASE}/entrar?erro=segundo_fator`);
    expect(await nav.sessao()).toBeNull();
    expect(await sessoesDe(email)).toHaveLength(antes.length);
  });

  it('é opcional para clientes e obrigatória para o admin da plataforma', async () => {
    const { auth } = ambiente;
    const cliente = await comDoisFatores('otto@exemplo.test');
    const desligar = await cliente.nav.pedir('/two-factor/disable', { password: cliente.senha });
    expect(desligar.status).toBe(200);
    expect(await exigirSessao(auth, cliente.nav.headers())).toMatchObject({ doisFatores: false });
    await expect(exigirAdminPlataforma(auth, cliente.nav.headers())).rejects.toMatchObject({
      status: 403,
    });
    await expect(exigirSessao(auth, new Headers())).rejects.toMatchObject({ status: 401 });

    const admin = await contaPronta('paula@exemplo.test');
    await database.db
      .update(user)
      .set({ adminPlataforma: true })
      .where(eq(user.email, admin.email));
    await admin.nav.entrar(admin.email, admin.senha);
    expect(await lerSessao(auth, admin.nav.headers())).toMatchObject({
      adminPlataforma: true,
      doisFatores: false,
    });
    await expect(exigirSessao(auth, admin.nav.headers())).rejects.toMatchObject({
      status: 403,
      message: 'Ative a verificação em duas etapas',
    });

    const ativacao = await admin.nav.pedir('/two-factor/enable', { password: admin.senha });
    const segredo = new URL(String(ativacao.corpo!.totpURI)).searchParams.get('secret')!;
    await admin.nav.pedir('/two-factor/verify-totp', { code: codigoTotp(segredo) });
    expect(await exigirAdminPlataforma(auth, admin.nav.headers())).toMatchObject({
      doisFatores: true,
    });
    const recusa = await admin.nav.pedir('/two-factor/disable', { password: admin.senha });
    expect(recusa).toMatchObject({ status: 403, corpo: { code: 'ADMIN_EXIGE_2FA' } });
  });
});

describe('Google (provedor falso)', () => {
  /** Responde como o Google na troca do código; o resto segue para a rede (banco). */
  function googleFalso(email: string) {
    const parte = (dados: object) => Buffer.from(JSON.stringify(dados)).toString('base64url');
    const idToken = [
      parte({ alg: 'RS256', kid: 'falso' }),
      parte({ sub: `google-${email}`, email, email_verified: true, name: 'Pessoa Google' }),
      'assinatura',
    ].join('.');
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', (alvo: string | URL | Request, init?: RequestInit) => {
      const url = alvo instanceof Request ? alvo.url : String(alvo);
      if (url !== 'https://oauth2.googleapis.com/token') return real(alvo, init);
      return Promise.resolve(
        Response.json({ access_token: 'falso', id_token: idToken, token_type: 'Bearer' }),
      );
    });
  }

  async function entrarComGoogle(comGoogle: ReturnType<typeof montarAuth>, email: string) {
    googleFalso(email);
    const nav = navegador(comGoogle.auth);
    const inicio = await nav.pedir('/sign-in/social', {
      provider: 'google',
      callbackURL: '/painel',
    });
    const autorizacao = new URL(String(inicio.corpo!.url));
    expect(autorizacao.origin).toBe('https://accounts.google.com');
    const volta = await nav.pedir(
      `/callback/google?code=falso&state=${autorizacao.searchParams.get('state')}`,
    );
    return { nav, destino: volta.destino };
  }

  it('fica desligado sem credenciais', async () => {
    const resposta = await navegador(ambiente.auth).pedir('/sign-in/social', {
      provider: 'google',
    });
    expect(resposta.status).toBe(404);
  });

  it('cria a conta e abre a sessão', async () => {
    const comGoogle = montarAuth(login.db, { google: true });
    const { nav, destino } = await entrarComGoogle(comGoogle, 'quim@exemplo.test');
    expect(destino).toContain('/painel');
    expect(await nav.sessao()).toMatchObject({ user: { email: 'quim@exemplo.test' } });
  });

  it('não pula o segundo fator', async () => {
    const comGoogle = montarAuth(login.db, { google: true });
    const email = 'rosa@exemplo.test';
    await database.db
      .insert(user)
      .values({ nome: 'Rosa Teste', email, emailVerificado: true, twoFactorEnabled: true });
    const { nav, destino } = await entrarComGoogle(comGoogle, email);
    expect(destino).toBe(`${BASE}/entrar?erro=segundo_fator`);
    expect(await nav.sessao()).toBeNull();
    expect(await sessoesDe(email)).toHaveLength(0);
  });
});

describe('proteções gerais', () => {
  it('recusa pedido com cookie vindo de outro site', async () => {
    const { nav, senha, email } = await contaPronta('saulo@exemplo.test');
    await nav.entrar(email, senha);
    const resposta = await nav.pedir('/sign-out', {}, { origin: 'https://golpe.example' });
    expect(resposta.status).toBe(403);
    expect(await nav.sessao()).not.toBeNull();
  });

  it('não escreve e-mail em log', () => {
    expect(registros.join(' ')).not.toContain('exemplo.test');
  });
});
