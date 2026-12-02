// O outro lado do Web Push nos testes: um aparelho com chaves geradas na hora, que decifra o
// corpo (RFC 8291) com o `node:crypto`, e a conferência da assinatura VAPID (RFC 8292).
import {
  createDecipheriv,
  createECDH,
  createPublicKey,
  hkdfSync,
  randomBytes,
  verify,
} from 'node:crypto';

export function criarAparelho() {
  const ecdh = createECDH('prime256v1');
  const publica = ecdh.generateKeys();
  const auth = randomBytes(16);

  function decifrar(corpo: Buffer): unknown {
    const sal = corpo.subarray(0, 16);
    const doServidor = corpo.subarray(21, 21 + corpo[20]!);
    const cifrado = corpo.subarray(21 + corpo[20]!);
    const derivar = (ikm: Buffer, comSal: Buffer, info: Buffer, bytes: number) =>
      Buffer.from(hkdfSync('sha256', ikm, comSal, info, bytes));
    const material = derivar(
      ecdh.computeSecret(doServidor),
      auth,
      Buffer.concat([Buffer.from('WebPush: info\0'), publica, doServidor]),
      32,
    );
    const cek = derivar(material, sal, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
    const iv = derivar(material, sal, Buffer.from('Content-Encoding: nonce\0'), 12);
    const cifra = createDecipheriv('aes-128-gcm', cek, iv);
    cifra.setAuthTag(cifrado.subarray(-16));
    const claro = Buffer.concat([cifra.update(cifrado.subarray(0, -16)), cifra.final()]);
    if (claro.at(-1) !== 2) throw new Error('Registro sem o delimitador final');
    return JSON.parse(claro.subarray(0, -1).toString());
  }

  return {
    chaves: { p256dh: publica.toString('base64url'), auth: auth.toString('base64url') },
    decifrar,
  };
}

/** Confere a assinatura do cabeçalho `Authorization` e devolve as declarações do token. */
export function conferirVapid(cabecalho: string, publica: string) {
  const [, token = '', chave = ''] = /^vapid t=([\w.-]+), k=([\w-]+)$/.exec(cabecalho) ?? [];
  if (chave !== publica) throw new Error('Chave pública diferente');
  const [topo = '', corpo = '', assinatura = ''] = token.split('.');
  const bytes = Buffer.from(publica, 'base64url');
  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x: bytes.subarray(1, 33).toString('base64url'),
    y: bytes.subarray(33).toString('base64url'),
  };
  const valida = verify(
    'sha256',
    Buffer.from(`${topo}.${corpo}`),
    { key: createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' },
    Buffer.from(assinatura, 'base64url'),
  );
  if (!valida) throw new Error('Assinatura VAPID inválida');
  const ler = (parte: string) => JSON.parse(Buffer.from(parte, 'base64url').toString()) as object;
  return { topo: ler(topo), corpo: ler(corpo) as { aud: string; exp: number; sub: string } };
}
