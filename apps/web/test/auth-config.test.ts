// Configuração fechada por padrão e os adaptadores externos, sem rede.
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { captchaFalso, captchaFechado, criarCaptcha, turnstile } from '../src/server/auth/captcha';
import { configPublica, ehModoLocal, enderecos } from '../src/server/auth/config';
import { criarMailer, modelos, resend } from '../src/server/auth/email';
import { aplicarBancoDeAuth, varsLocais } from '../src/server/auth/vars-locais.mjs';

const segredo = randomBytes(32).toString('base64url');
const local = new URL('http://localhost:3000/api/auth/ok');
const publico = new URL('https://app.imobiliary.test/api/auth/ok');

describe('configuração', () => {
  it('só liga o modo local em endereço local', () => {
    expect(ehModoLocal({ AUTH_MODO: 'local' }, local)).toBe(true);
    expect(ehModoLocal({ AUTH_MODO: 'local' }, publico)).toBe(false);
    expect(ehModoLocal({}, local)).toBe(false);
  });

  it('sem segredo ou sem endereço do painel, não atende', () => {
    expect(() => enderecos({}, local)).toThrow('Serviço indisponível');
    expect(() => enderecos({ BETTER_AUTH_SECRET: 'curto', AUTH_MODO: 'local' }, local)).toThrow();
    expect(() => enderecos({ BETTER_AUTH_SECRET: segredo }, publico)).toThrow();
    expect(
      enderecos({ BETTER_AUTH_SECRET: segredo, BETTER_AUTH_URL: publico.origin }, local),
    ).toMatchObject({ local: false, baseURL: publico.origin });
    expect(enderecos({ BETTER_AUTH_SECRET: segredo, AUTH_MODO: 'local' }, local)).toMatchObject({
      baseURL: local.origin,
    });
  });

  it('só oferece Google e Turnstile com as duas chaves', () => {
    expect(configPublica({ GOOGLE_CLIENT_ID: 'x', TURNSTILE_SITE_KEY: 'y' })).toEqual({
      google: false,
      turnstileSiteKey: null,
    });
    expect(
      configPublica({
        GOOGLE_CLIENT_ID: 'x',
        GOOGLE_CLIENT_SECRET: 'z',
        TURNSTILE_SITE_KEY: 'y',
        TURNSTILE_SECRET_KEY: 'w',
      }),
    ).toEqual({ google: true, turnstileSiteKey: 'y' });
  });

  it('no `vite dev`, leva ao Worker só as variáveis de autenticação', () => {
    const pasta = mkdtempSync(join(tmpdir(), 'auth-vars-'));
    try {
      const arquivo = join(pasta, '.dev.vars');
      writeFileSync(arquivo, 'DATABASE_URL=dono\nDATABASE_AUTH_URL=auth\nGOOGLE_CLIENT_ID=id\n');
      const env: Record<string, string | undefined> = {};
      aplicarBancoDeAuth(env, arquivo);
      expect(env).toEqual({
        CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_AUTH: 'auth',
      });
      const vars = varsLocais(arquivo);
      expect(Object.keys(vars).sort()).toEqual([
        'AUTH_MODO',
        'BETTER_AUTH_SECRET',
        'GOOGLE_CLIENT_ID',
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
