// Configuração fechada por padrão e os adaptadores externos, sem rede.
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { captchaFalso, captchaFechado, criarCaptcha, turnstile } from '../src/server/auth/captcha';
import { configPublica, ehModoLocal, enderecos, origemDoPainel } from '../src/server/auth/config';
import { criarMailer, modelos, resend } from '../src/server/auth/email';
import { aplicarLogins, varsLocais } from '../src/server/auth/vars-locais.mjs';

const segredo = randomBytes(32).toString('base64url');
const local = new URL('http://localhost:3000/api/auth/ok');
const publico = new URL('https://imobiliary.test/api/auth/ok');

describe('configuração', () => {
  it('só liga o modo local em endereço local', () => {
    expect(ehModoLocal({ AUTH_MODO: 'local' }, local)).toBe(true);
    expect(ehModoLocal({ AUTH_MODO: 'local' }, new URL('http://alfa.localhost:3000/'))).toBe(true);
    expect(ehModoLocal({ AUTH_MODO: 'local' }, publico)).toBe(false);
    expect(ehModoLocal({}, local)).toBe(false);
  });

  it('sem segredo ou sem endereço do painel, não atende', () => {
    expect(() => enderecos({}, local)).toThrow('Serviço indisponível');
    expect(() => enderecos({ BETTER_AUTH_SECRET: 'curto', AUTH_MODO: 'local' }, local)).toThrow();
    expect(() => enderecos({ BETTER_AUTH_SECRET: segredo }, publico)).toThrow();
    expect(enderecos({ BETTER_AUTH_SECRET: segredo, AUTH_MODO: 'local' }, local)).toMatchObject({
      baseURL: local.origin,
    });
  });

  it('atende no domínio raiz e nos subdomínios, nunca em host alheio', () => {
    const vars = { BETTER_AUTH_SECRET: segredo, BETTER_AUTH_URL: publico.origin };
    for (const origem of [
      'https://imobiliary.test',
      'https://www.imobiliary.test',
      'https://alfa-imoveis.imobiliary.test',
    ]) {
      expect(enderecos(vars, new URL(`${origem}/api/auth/ok`))).toMatchObject({ baseURL: origem });
    }
    for (const fora of [
      'https://marinatoledo.com.br',
      'https://imobiliary.test.golpe.example',
      'https://golpeimobiliary.test',
      'http://imobiliary.test',
      'https://imobiliary.test:8443',
    ]) {
      expect(origemDoPainel(vars, new URL(fora)), fora).toBeNull();
      expect(() => enderecos(vars, new URL(fora))).toThrow('Não encontrado');
    }
  });

  it('só oferece Google e Turnstile com as duas chaves, e Google só no endereço principal', () => {
    const vars = { BETTER_AUTH_URL: publico.origin, GOOGLE_CLIENT_ID: 'x' };
    expect(configPublica({ ...vars, TURNSTILE_SITE_KEY: 'y' }, publico)).toEqual({
      google: false,
      turnstileSiteKey: null,
    });
    const completas = {
      ...vars,
      GOOGLE_CLIENT_SECRET: 'z',
      TURNSTILE_SITE_KEY: 'y',
      TURNSTILE_SECRET_KEY: 'w',
    };
    expect(configPublica(completas, publico)).toEqual({ google: true, turnstileSiteKey: 'y' });
    const subdominio = new URL('https://alfa.imobiliary.test/entrar');
    expect(configPublica(completas, subdominio).google).toBe(false);
  });

  it('nos servidores locais, leva ao Worker os logins dos papéis e as variáveis', () => {
    const pasta = mkdtempSync(join(tmpdir(), 'auth-vars-'));
    try {
      const arquivo = join(pasta, '.dev.vars');
      writeFileSync(
        arquivo,
        'DATABASE_URL=dono\nDATABASE_APP_URL=app\nDATABASE_AUTH_URL=auth\n' +
          'DATABASE_ADMIN_URL=admin\nGOOGLE_CLIENT_ID=id\n',
      );
      const env: Record<string, string | undefined> = {};
      aplicarLogins(env, arquivo);
      expect(env).toEqual({
        CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: 'app',
        CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_AUTH: 'auth',
        CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_ADMIN: 'admin',
      });
      const vars = varsLocais(arquivo);
      expect(Object.keys(vars).sort()).toEqual([
        'AUTH_MODO',
        'BETTER_AUTH_SECRET',
        'GOOGLE_CLIENT_ID',
        'IP_HASH_SALT',
      ]);
    } finally {
      rmSync(pasta, { recursive: true });
    }
  });
});

describe('Turnstile', () => {
  it('falha fechado sem chaves fora do modo local', async () => {
    expect(criarCaptcha({}, false)).toBe(captchaFechado);
    expect(criarCaptcha({}, true)).toBe(captchaFalso);
    expect(await captchaFechado.verificar('x', null)).toBe(false);
  });

  it('confere a resposta no siteverify', async () => {
    const buscar = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ success: true })));
    expect(await turnstile('s', buscar).verificar('t', '203.0.113.9')).toBe(true);
    expect(JSON.parse(buscar.mock.calls[0]![1]!.body as string)).toEqual({
      secret: 's',
      response: 't',
      remoteip: '203.0.113.9',
    });
    const fora = () => Promise.reject(new Error('sem rede'));
    expect(await turnstile('s', fora).verificar('t', null)).toBe(false);
  });
});

describe('e-mail', () => {
  const email = modelos.novaSenha('pessoa@exemplo.test', 'http://localhost/x');

  it('sem chave fora do modo local, não finge que enviou', async () => {
    await expect(criarMailer({}, false).enviar(email)).rejects.toThrow('sem configuração');
  });

  it('envia pelo Resend sem repetir o destinatário no erro', async () => {
    const buscar = vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}', { status: 422 })));
    const erro = await resend('chave', 'no-reply@exemplo.test', buscar)
      .enviar(email)
      .catch((e: Error) => e.message);
    expect(erro).toBe('Resend respondeu 422');
    expect(JSON.parse(buscar.mock.calls[0]![1]!.body as string)).toMatchObject({
      to: ['pessoa@exemplo.test'],
      subject: 'Crie uma nova senha',
    });
  });
});
