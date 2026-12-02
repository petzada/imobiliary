// Envio de Web Push: cifra `aes128gcm` (RFC 8291) e assinatura VAPID (RFC 8292) com WebCrypto.
// Sem APIs do Worker nem de Node. `canalPush` é o canal da fila de avisos (E11-04).
// Nunca registrar o endpoint em log: ele identifica o aparelho.
import { comoFalha, falhaHttp, FalhaDeEnvio, type NotificationChannel } from './canal';
import { type Buscar, buscarPadrao, type Bytes, type ParDeChaves, web } from './web';

export interface InscricaoPush {
  endpoint: string;
  chaves: { p256dh: string; auth: string };
}

/** Corpo que o service worker do painel entende. */
export interface AvisoPush {
  titulo: string;
  texto: string;
  /** Tela do painel que o toque abre. */
  caminho: string;
}

/** `expirada`: o aparelho cancelou; apague a inscrição. */
export type ResultadoPush = 'entregue' | 'expirada';

export interface PushSender {
  enviar(inscricao: InscricaoPush, aviso: AvisoPush): Promise<ResultadoPush>;
}

export interface ChavesVapid {
  publica: string;
  privada: string;
  /** `mailto:` ou `https:` de quem envia. */
  contato: string;
}

export interface VariaveisPush {
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}

export function vapidDe(vars: VariaveisPush): ChavesVapid | null {
  const { VAPID_PUBLIC_KEY: publica, VAPID_PRIVATE_KEY: privada, VAPID_SUBJECT } = vars;
  if (!publica || !privada) return null;
  return { publica, privada, contato: VAPID_SUBJECT || 'https://imobiliary.com.br' };
}

const { subtle } = web.crypto;
const texto = new web.TextEncoder();

export function deBase64Url(valor: string): Bytes {
  const binario = web.atob(valor.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(binario, (c) => c.charCodeAt(0));
}

export const paraBase64Url = (bytes: Uint8Array): string =>
  web
    .btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');

function juntar(...partes: Uint8Array[]): Bytes {
  const saida = new Uint8Array(partes.reduce((total, p) => total + p.length, 0));
  let posicao = 0;
  for (const parte of partes) {
    saida.set(parte, posicao);
    posicao += parte.length;
  }
  return saida;
}

async function hkdf(segredo: Bytes, sal: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const chave = await subtle.importKey('raw', segredo, 'HKDF', false, ['deriveBits']);
  const params = { name: 'HKDF', hash: 'SHA-256', salt: sal, info };
  return new Uint8Array(await subtle.deriveBits(params, chave, bytes * 8));
}

const ECDH = { name: 'ECDH', namedCurve: 'P-256' };

/** JWK de uma chave P-256 a partir do ponto público (65 bytes) e do escalar privado. */
function jwk(publica: Bytes, privada: string) {
  const x = paraBase64Url(publica.slice(1, 33));
  const y = paraBase64Url(publica.slice(33));
  return { kty: 'EC', crv: 'P-256', x, y, d: privada };
}

/** Sorteados a cada envio; fixos só no vetor de teste da RFC. */
export interface Efemeros {
  sal: Bytes;
  par: ParDeChaves;
}

async function sortear(): Promise<Efemeros> {
  const par = await subtle.generateKey(ECDH, false, ['deriveBits']);
  return { sal: web.crypto.getRandomValues(new Uint8Array(16)), par };
}

export async function cifrar(
  conteudo: Bytes,
  { p256dh, auth }: InscricaoPush['chaves'],
  efemeros?: Efemeros,
): Promise<Bytes> {
  const { sal, par } = efemeros ?? (await sortear());
  const doAparelho = deBase64Url(p256dh);
  const minha = new Uint8Array(await subtle.exportKey('raw', par.publicKey));
  const dele = await subtle.importKey('raw', doAparelho, ECDH, false, []);
  const comum = new Uint8Array(
    await subtle.deriveBits({ name: 'ECDH', public: dele }, par.privateKey, 256),
  );
  const info = juntar(texto.encode('WebPush: info\0'), doAparelho, minha);
  const material = await hkdf(comum, deBase64Url(auth), info, 32);
  const cek = await hkdf(material, sal, texto.encode('Content-Encoding: aes128gcm\0'), 16);
  const iv = await hkdf(material, sal, texto.encode('Content-Encoding: nonce\0'), 12);
  const chave = await subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // Um único registro: o delimitador 2 marca o último.
  const cifrado = await subtle.encrypt(
    { name: 'AES-GCM', iv },
    chave,
    juntar(conteudo, Uint8Array.of(2)),
  );
  // Cabeçalho: sal, tamanho do registro (4096) e a chave pública efêmera.
  const cabecalho = juntar(sal, Uint8Array.of(0, 0, 16, 0, minha.length), minha);
  return juntar(cabecalho, new Uint8Array(cifrado));
}

const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' };

async function autorizacao(endpoint: string, vapid: ChavesVapid, agora: number) {
  const parte = (valor: object) => paraBase64Url(texto.encode(JSON.stringify(valor)));
  const corpo = `${parte({ typ: 'JWT', alg: 'ES256' })}.${parte({
    aud: new web.URL(endpoint).origin,
    exp: Math.floor(agora / 1000) + 12 * 60 * 60,
    sub: vapid.contato,
  })}`;
  const privada = jwk(deBase64Url(vapid.publica), vapid.privada);
  const chave = await subtle.importKey('jwk', privada, ECDSA, false, ['sign']);
  const assinatura = await subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    chave,
    texto.encode(corpo),
  );
  return `vapid t=${corpo}.${paraBase64Url(new Uint8Array(assinatura))}, k=${vapid.publica}`;
}

export function webPush(
  vapid: ChavesVapid,
  buscar: Buscar = buscarPadrao,
  prazoMs = 10_000,
): PushSender {
  return {
    async enviar(inscricao, aviso) {
      const conteudo = texto.encode(JSON.stringify(aviso));
      // Os serviços de push aceitam cerca de 4 KB cifrados.
      if (conteudo.length > 3000) throw new FalhaDeEnvio('push_aviso_grande', false);
      const resposta = await buscar(inscricao.endpoint, {
        method: 'POST',
        // O endpoint veio do navegador: não seguir para outro lugar.
        redirect: 'manual',
        headers: {
          authorization: await autorizacao(inscricao.endpoint, vapid, Date.now()),
          'content-encoding': 'aes128gcm',
          'content-type': 'application/octet-stream',
          ttl: '86400',
          urgency: 'high',
        },
        body: await cifrar(conteudo, inscricao.chaves),
        signal: web.AbortSignal.timeout(prazoMs),
      });
      if (resposta.status === 404 || resposta.status === 410) return 'expirada';
      if (!resposta.ok) throw falhaHttp('push', resposta.status);
      return 'entregue';
    },
  };
}

/** O canal `push`: um aparelho por vez. */
export function canalPush(sender: PushSender): NotificationChannel<'push'> {
  return {
    canal: 'push',
    async enviar({ inscricao }, { push }) {
      try {
        const resultado = await sender.enviar(inscricao, push);
        return { resultado: resultado === 'expirada' ? 'destino_expirado' : 'enviado' };
      } catch (erro) {
        throw comoFalha(erro);
      }
    },
  };
}

/** Para testes de quem envia: nada sai da máquina. */
export function pushFalso(resultado: ResultadoPush = 'entregue') {
  const enviados: { inscricao: InscricaoPush; aviso: AvisoPush }[] = [];
  return {
    enviados,
    enviar(inscricao: InscricaoPush, aviso: AvisoPush) {
      enviados.push({ inscricao, aviso });
      return Promise.resolve(resultado);
    },
  } satisfies PushSender & { enviados: unknown };
}
