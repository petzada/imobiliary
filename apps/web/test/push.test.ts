// Envio de Web Push (E09-05) sem rede: o `fetch` é falso e o aparelho dos testes decifra o corpo.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

import { describe, expect, it } from 'vitest';

import {
  cifrar,
  deBase64Url,
  paraBase64Url,
  pushFalso,
  vapidDe,
  webPush,
  type PushSender,
} from '@imobiliary/shared/notify';
import { gerarVapid, gravarVapid } from '../scripts/gera-vapid.mjs';
import { endpointAceito } from '../src/server/notifications/inscricoes';
import { conferirVapid, criarAparelho } from './push-apoio';

const aviso = { titulo: 'Novo contato', texto: 'Casa na Rua das Acácias', caminho: '/leads' };
const endpoint = 'https://fcm.googleapis.com/fcm/send/aparelho-de-teste';

async function remetente(status = 201) {
  const chaves = await gerarVapid();
  const vapid = vapidDe(chaves)!;
  const pedidos: { url: string; init: RequestInit }[] = [];
  const buscar = ((url: string, init: RequestInit) => {
    pedidos.push({ url, init });
    return Promise.resolve(new Response(null, { status }));
  }) as typeof fetch;
  return { vapid, pedidos, sender: webPush(vapid, buscar) };
}

describe('cifra aes128gcm', () => {
  // Exemplo da RFC 8291, §5 e apêndice A. São valores públicos do documento, não segredos.
  it('reproduz o vetor da RFC 8291', async () => {
    const efemera = deBase64Url(
      'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
    );
    const ecdh = { name: 'ECDH', namedCurve: 'P-256' };
    const jwk = {
      kty: 'EC',
      crv: 'P-256',
      x: paraBase64Url(efemera.slice(1, 33)),
      y: paraBase64Url(efemera.slice(33)),
      d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
    };
    const par = {
      publicKey: await crypto.subtle.importKey('raw', efemera, ecdh, true, []),
      privateKey: await crypto.subtle.importKey('jwk', jwk, ecdh, false, ['deriveBits']),
    };
    const corpo = await cifrar(
      new TextEncoder().encode('When I grow up, I want to be a watermelon'),
      {
        p256dh:
          'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
        auth: 'BTBZMqHH6r4Tts7J_aSIgg',
      },
      { sal: deBase64Url('DGv6ra1nlYgDCS1FRnbzlw'), par },
    );
    expect(paraBase64Url(corpo)).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmY' +
        'WAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexS' +
        'gSxsj_Qulcy4a-fN',
    );
  });
});

describe('envio', () => {
  it('assina com VAPID, cifra para o aparelho e não segue redirecionamento', async () => {
    const { vapid, pedidos, sender } = await remetente();
    const aparelho = criarAparelho();
    expect(await sender.enviar({ endpoint, chaves: aparelho.chaves }, aviso)).toBe('entregue');

    const [{ url, init }] = pedidos as [(typeof pedidos)[number]];
    expect(url).toBe(endpoint);
    expect(init).toMatchObject({ method: 'POST', redirect: 'manual' });
    const cabecalhos = init.headers as Record<string, string>;
    expect(cabecalhos).toMatchObject({ 'content-encoding': 'aes128gcm', ttl: '86400' });
    const { topo, corpo } = conferirVapid(cabecalhos.authorization!, vapid.publica);
    expect(topo).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(corpo.aud).toBe('https://fcm.googleapis.com');
    expect(corpo.sub).toBe('https://imobiliary.com.br');
    // A RFC 8292 aceita no máximo 24 h.
    const horas = (corpo.exp - Date.now() / 1000) / 3600;
    expect(horas).toBeGreaterThan(11);
    expect(horas).toBeLessThanOrEqual(12);
    expect(aparelho.decifrar(Buffer.from(init.body as Uint8Array))).toEqual(aviso);
  });

  it('aparelho que cancelou volta como expirado; outra falha não repete o endpoint', async () => {
    const inscricao = { endpoint, chaves: criarAparelho().chaves };
    for (const status of [404, 410]) {
      expect(await (await remetente(status)).sender.enviar(inscricao, aviso)).toBe('expirada');
    }
    for (const status of [302, 429, 500]) {
      const falha = (await remetente(status)).sender.enviar(inscricao, aviso);
      await expect(falha).rejects.toMatchObject({ codigo: `push_${status}` });
      await expect(falha).rejects.not.toThrow(/aparelho-de-teste/);
    }
    const grande = { ...aviso, texto: 'a'.repeat(4000) };
    await expect((await remetente()).sender.enviar(inscricao, grande)).rejects.toMatchObject({
      codigo: 'push_aviso_grande',
    });
  });

  it('a implementação falsa guarda o que seria enviado', async () => {
    const falso = pushFalso('expirada');
    const sender: PushSender = falso;
    const inscricao = { endpoint, chaves: criarAparelho().chaves };
    expect(await sender.enviar(inscricao, aviso)).toBe('expirada');
    expect(falso.enviados).toEqual([{ inscricao, aviso }]);
  });

  it('sem as duas chaves o ambiente não envia', () => {
    expect(vapidDe({})).toBeNull();
    expect(vapidDe({ VAPID_PUBLIC_KEY: 'a' })).toBeNull();
  });
});

describe('endpoints aceitos', () => {
  it('só os serviços de push dos navegadores, em https', () => {
    for (const aceito of [
      endpoint,
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/abc',
      'https://wns2-bl2p.notify.windows.com/w/?token=abc',
    ]) {
      expect(endpointAceito(aceito), aceito).toBe(true);
    }
    for (const recusado of [
      'http://fcm.googleapis.com/x',
      'https://fcm.googleapis.com:8443/x',
      'https://usuario@fcm.googleapis.com/x',
      'https://fcm.googleapis.com.exemplo.com/x',
      'https://exemplopush.apple.com/x',
      'https://127.0.0.1/x',
      'http://localhost:9999/x',
      'https://intranet.exemplo.com/x',
    ]) {
      expect(endpointAceito(recusado), recusado).toBe(false);
    }
  });

  it('no modo local aceita o serviço falso da própria máquina', () => {
    expect(endpointAceito('http://127.0.0.1:9999/x', true)).toBe(true);
    expect(endpointAceito('http://exemplo.com/x', true)).toBe(false);
  });
});

describe('chaves VAPID no .dev.vars', () => {
  it('gera o par uma vez e preserva o resto do arquivo', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'vapid-'));
    const arquivo = join(pasta, '.dev.vars');
    try {
      writeFileSync(arquivo, 'OUTRA=1');
      expect(await gravarVapid(arquivo)).toBe(true);
      const primeira = readFileSync(arquivo, 'utf8');
      expect(await gravarVapid(arquivo)).toBe(false);
      expect(readFileSync(arquivo, 'utf8')).toBe(primeira);
      const lidas = parseEnv(primeira);
      expect(lidas.OUTRA).toBe('1');
      expect(deBase64Url(lidas.VAPID_PUBLIC_KEY!)).toHaveLength(65);
      expect(deBase64Url(lidas.VAPID_PRIVATE_KEY!)).toHaveLength(32);
    } finally {
      rmSync(pasta, { recursive: true, force: true });
    }
  });
});
