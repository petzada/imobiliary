// `ip_hash`: HMAC-SHA256 do IP com um sal secreto do servidor. O IP em claro não é gravado nem
// registrado em log. O mesmo IP e sal dão o mesmo hash (limite de taxa, RNF-22); sem o sal não dá
// para testar endereços contra o banco. WebCrypto: roda nos Workers e no Node.
import { ConsentError } from './texts';

/** Segredo do ambiente (Wrangler secret / `.dev.vars`). Trocá-lo desliga a comparação com o passado. */
export const IP_SALT_ENV = 'IP_HASH_SALT';
export const IP_SALT_MIN_LENGTH = 32;

// O pacote compila sem tipos de DOM; estas APIs existem nos Workers, no Node e no navegador.
const web = globalThis as unknown as {
  URL: new (url: string) => { hostname: string };
  TextEncoder: new () => { encode(text: string): Uint8Array };
  crypto: {
    subtle: {
      importKey(
        format: 'raw',
        key: Uint8Array,
        algorithm: { name: 'HMAC'; hash: 'SHA-256' },
        extractable: boolean,
        usages: ['sign'],
      ): Promise<object>;
      sign(algorithm: 'HMAC', key: object, data: Uint8Array): Promise<ArrayBuffer>;
    };
  };
};

/** Uma forma só por endereço: IPv6 comprimido e IPv4 mapeado como IPv4. */
function canonical(ip: string): string {
  const value = ip.trim().toLowerCase();
  if (!value.includes(':')) return value;
  let address: string;
  try {
    address = new web.URL(`http://[${value}]`).hostname.slice(1, -1);
  } catch {
    return value;
  }
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(address);
  if (!mapped) return address;
  const [high, low] = [mapped[1]!, mapped[2]!].map((group) => parseInt(group, 16)) as [
    number,
    number,
  ];
  return [high >> 8, high & 255, low >> 8, low & 255].join('.');
}

/** Formato do que `hashIp` devolve, e o único que o banco aceita em `consent.ip_hash`. */
export const isIpHash = (value: string) => /^[0-9a-f]{64}$/.test(value);

const encode = (text: string) => new web.TextEncoder().encode(text);

/**
 * `ip` vem do cabeçalho confiável da borda (`CF-Connecting-IP`); ausente, devolve `null`.
 * Sem sal forte, falha: nunca há hash sem sal.
 */
export async function hashIp(
  ip: string | null | undefined,
  salt: string | undefined,
): Promise<string | null> {
  if (!salt || salt.length < IP_SALT_MIN_LENGTH) {
    throw new ConsentError(
      `${IP_SALT_ENV} ausente ou com menos de ${IP_SALT_MIN_LENGTH} caracteres.`,
    );
  }
  if (!ip?.trim()) return null;
  const key = await web.crypto.subtle.importKey(
    'raw',
    encode(salt),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digest = await web.crypto.subtle.sign('HMAC', key, encode(`ip:${canonical(ip)}`));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
