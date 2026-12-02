// Link de um clique "ainda está disponível?" (RF-45): `GET /api/v1/listings/available/{token}`.
// O aviso na fila leva só o `listingId`; quem entrega (E11-04) assina um link por destinatário.
// O token é assinado (HMAC-SHA256) e vence. É de uso único porque só vale enquanto o imóvel não
// foi confirmado depois da emissão: quem confere isso é o servidor (apps/web).
import { httpPath } from '../contracts/api/http';
import { Id } from '../contracts/primitives';
import { diasAntes, PRAZOS_DIAS } from './prazos';

/** Segredo do ambiente (Wrangler secret / `.dev.vars`), o mesmo em quem assina e quem confere. */
export const LINK_SECRET_ENV = 'LINK_SECRET';
export const LINK_SECRET_MIN_LENGTH = 32;

export interface DestinoDoLink {
  orgId: string;
  listingId: string;
  /** Quem recebe: o responsável ou um gestor. */
  userId: string;
}

export interface LinkDeDisponibilidade extends DestinoDoLink {
  emitidoEm: Date;
}

export type Leitura =
  { ok: true; link: LinkDeDisponibilidade } | { ok: false; motivo: 'invalido' | 'expirado' };

// O pacote compila sem tipos de DOM; estas APIs existem nos Workers, no Node e no navegador.
const web = globalThis as unknown as {
  TextEncoder: new () => { encode(text: string): Uint8Array };
  btoa(binary: string): string;
  atob(base64: string): string;
  crypto: {
    subtle: {
      importKey(
        format: 'raw',
        key: Uint8Array,
        algorithm: { name: 'HMAC'; hash: 'SHA-256' },
        extractable: boolean,
        usages: ('sign' | 'verify')[],
      ): Promise<object>;
      sign(algorithm: 'HMAC', key: object, data: Uint8Array): Promise<ArrayBuffer>;
      verify(
        algorithm: 'HMAC',
        key: object,
        signature: Uint8Array,
        data: Uint8Array,
      ): Promise<boolean>;
    };
  };
};

const bytes = (texto: string) => new web.TextEncoder().encode(texto);
const base64url = (binario: string) =>
  web.btoa(binario).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const deBase64url = (texto: string) => web.atob(texto.replaceAll('-', '+').replaceAll('_', '/'));
/** Separa este uso de qualquer outro link assinado com o mesmo segredo. */
const assinado = (corpo: string) => bytes(`disponibilidade.v1.${corpo}`);

function chave(segredo: string | undefined) {
  if (!segredo || segredo.length < LINK_SECRET_MIN_LENGTH) {
    throw new Error(`${LINK_SECRET_ENV} ausente ou com menos de ${LINK_SECRET_MIN_LENGTH} letras.`);
  }
  return web.crypto.subtle.importKey(
    'raw',
    bytes(segredo),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

/** Use em `emitidoEm` o `ocorridoEm` do aviso: a reentrega da fila gera o mesmo link. */
export async function assinarDisponibilidade(
  segredo: string | undefined,
  { orgId, listingId, userId }: DestinoDoLink,
  emitidoEm: Date,
): Promise<string> {
  const ids = [orgId, listingId, userId].map((id) => Id.parse(id));
  const corpo = base64url(JSON.stringify([...ids, emitidoEm.getTime()]));
  const assinatura = await web.crypto.subtle.sign('HMAC', await chave(segredo), assinado(corpo));
  return `${corpo}.${base64url(String.fromCharCode(...new Uint8Array(assinatura)))}`;
}

export async function lerDisponibilidade(
  segredo: string | undefined,
  token: string,
  agora = new Date(),
): Promise<Leitura> {
  const invalido = { ok: false, motivo: 'invalido' } as const;
  const key = await chave(segredo);
  const [corpo, assinatura, ...resto] = token.split('.');
  if (!corpo || !assinatura || resto.length) return invalido;
  let link: LinkDeDisponibilidade;
  try {
    const marca = Uint8Array.from(deBase64url(assinatura), (letra) => letra.charCodeAt(0));
    if (!(await web.crypto.subtle.verify('HMAC', key, marca, assinado(corpo)))) return invalido;
    const [orgId, listingId, userId, emitido] = JSON.parse(deBase64url(corpo)) as unknown[];
    if (!Number.isSafeInteger(emitido)) return invalido;
    link = {
      orgId: Id.parse(orgId),
      listingId: Id.parse(listingId),
      userId: Id.parse(userId),
      emitidoEm: new Date(emitido as number),
    };
  } catch {
    return invalido;
  }
  if (link.emitidoEm <= diasAntes(agora, PRAZOS_DIAS.link))
    return { ok: false, motivo: 'expirado' };
  return { ok: true, link };
}

/** Caminho do link, sobre o domínio do produto. */
export const caminhoDoLink = (token: string) =>
  httpPath('listingAvailable').replace('{tokenAssinado}', token);
