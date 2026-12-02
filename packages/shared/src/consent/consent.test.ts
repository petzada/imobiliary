import { describe, expect, it } from 'vitest';
import { ConsentPurpose, ContactConsents } from '../contracts';
import {
  CONSENT_TEXTS,
  consentCheckbox,
  ConsentError,
  consentText,
  contactCheckboxes,
  CURRENT_CONSENT_VERSION,
  hashIp,
} from '.';

// O pacote compila sem tipos de DOM nem de Node.
const web = globalThis as unknown as {
  TextEncoder: new () => { encode(text: string): Uint8Array };
  crypto: { subtle: { digest(algorithm: 'SHA-256', data: Uint8Array): Promise<ArrayBuffer> } };
};

/** SHA-256 (16 primeiros caracteres) de cada texto publicado. Só se acrescentam linhas. */
const PUBLISHED: Record<string, string> = {
  'contato@v1': '3326726cfcd6af22',
  'marketing@v1': 'f2e3e3bdc3a7d8f2',
  'aviso_whatsapp@v1': 'ced2fd55997011a5',
  'termos@v1': '4de56e4cda59f472',
  'dpa@v1': 'edc4cb44474fe0d8',
};

async function digest(text: string) {
  const bytes = await web.crypto.subtle.digest('SHA-256', new web.TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 16);
}

describe('textos', () => {
  it('versão publicada não muda nem some', async () => {
    const entries = await Promise.all(
      Object.entries(CONSENT_TEXTS).flatMap(([purpose, versions]) =>
        Object.entries(versions).map(
          async ([version, text]) => [`${purpose}@${version}`, await digest(text)] as const,
        ),
      ),
    );
    expect(Object.fromEntries(entries)).toEqual(PUBLISHED);
  });

  it('toda finalidade tem versão atual que cabe no contrato', () => {
    for (const purpose of ConsentPurpose.options) {
      const version = CURRENT_CONSENT_VERSION[purpose];
      expect(consentText(purpose, version).length).toBeGreaterThan(20);
      expect(ContactConsents.safeParse({ contato: true, textoVersao: version }).success).toBe(true);
    }
  });

  it('contato e marketing têm as mesmas versões', () => {
    expect(Object.keys(CONSENT_TEXTS.marketing)).toEqual(Object.keys(CONSENT_TEXTS.contato));
    expect(CURRENT_CONSENT_VERSION.marketing).toBe(CURRENT_CONSENT_VERSION.contato);
  });

  it('recusa versão desconhecida', () => {
    for (const version of ['v999', 'toString', '']) {
      expect(() => consentText('contato', version)).toThrow(ConsentError);
    }
  });
});

describe('checkbox', () => {
  it('nenhum nasce marcado', () => {
    for (const purpose of ConsentPurpose.options) {
      expect(consentCheckbox(purpose).defaultChecked).toBe(false);
    }
  });

  it('o formulário de contato separa o marketing, que é opcional', () => {
    expect(contactCheckboxes().map((box) => [box.name, box.required])).toEqual([
      ['contato', true],
      ['marketing', false],
    ]);
  });
});

describe('ip_hash', () => {
  const salt = 'sal-de-teste-com-32-caracteres!!';
  const ip = '203.0.113.7';

  it('é estável, depende do sal e não contém o IP', async () => {
    const hash = await hashIp(ip, salt);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashIp(` ${ip} `, salt)).toBe(hash);
    expect(await hashIp(ip, `${salt}x`)).not.toBe(hash);
    expect(await hashIp('203.0.113.8', salt)).not.toBe(hash);
    expect(hash).not.toContain('203');
    expect(hash).not.toBe(await digest(ip));
  });

  it('trata formas do mesmo endereço como uma só', async () => {
    expect(await hashIp('2001:DB8:0:0:0:0:0:1', salt)).toBe(await hashIp('2001:db8::1', salt));
    expect(await hashIp(`::ffff:${ip}`, salt)).toBe(await hashIp(ip, salt));
  });

  it('sem IP devolve null; sem sal forte falha sem repetir o IP', async () => {
    for (const none of [null, undefined, '  ']) expect(await hashIp(none, salt)).toBeNull();
    for (const weak of [undefined, '', 'curto']) {
      await expect(hashIp(ip, weak)).rejects.toThrow(/^IP_HASH_SALT ausente/);
    }
  });
});
