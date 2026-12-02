// O "aplicativo autenticador" dos testes (RFC 6238: SHA-1, 6 dígitos, 30 s).
import { createHmac } from 'node:crypto';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function codigoTotp(segredoBase32: string, agora = Date.now()): string {
  let bits = '';
  for (const letra of segredoBase32.replace(/=+$/, '').toUpperCase()) {
    bits += BASE32.indexOf(letra).toString(2).padStart(5, '0');
  }
  const chave = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const passo = Buffer.alloc(8);
  passo.writeBigUInt64BE(BigInt(Math.floor(agora / 30_000)));
  const hmac = createHmac('sha1', chave).update(passo).digest();
  const inicio = hmac[hmac.length - 1]! & 15;
  return String((hmac.readUInt32BE(inicio) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
