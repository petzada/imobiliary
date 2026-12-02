// O pacote compila sem tipos de DOM nem de Node. Aqui fica o mínimo das APIs web que os canais
// usam; existem nos Workers, no Node e no navegador. Os tipos condicionais tomam os do ambiente
// de quem importa, para o `fetch` e as chaves de lá encaixarem sem conversão.
export type Bytes = Uint8Array<ArrayBuffer>;
export type Chave = typeof globalThis extends { CryptoKey: { prototype: infer K } } ? K : object;
type Sinal = typeof globalThis extends { AbortSignal: { prototype: infer S } } ? S : object;

export interface ParDeChaves {
  publicKey: Chave;
  privateKey: Chave;
}

export interface PedidoHttp {
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: string | Bytes;
  redirect?: 'manual';
  signal?: Sinal;
}

export interface RespostaHttp {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

/** O `fetch` do ambiente, ou um falso nos testes. */
export type Buscar = (url: string, pedido: PedidoHttp) => Promise<RespostaHttp>;

type Algoritmo = string | Readonly<Record<string, unknown>>;

interface Subtle {
  digest(algoritmo: Algoritmo, dados: Bytes): Promise<ArrayBuffer>;
  importKey(
    formato: 'raw' | 'jwk',
    chave: object,
    algoritmo: Algoritmo,
    exportavel: boolean,
    usos: string[],
  ): Promise<Chave>;
  exportKey(formato: 'raw', chave: Chave): Promise<ArrayBuffer>;
  generateKey(algoritmo: Algoritmo, exportavel: boolean, usos: string[]): Promise<ParDeChaves>;
  deriveBits(algoritmo: Algoritmo, chave: Chave, bits: number): Promise<ArrayBuffer>;
  encrypt(algoritmo: Algoritmo, chave: Chave, dados: Bytes): Promise<ArrayBuffer>;
  sign(algoritmo: Algoritmo, chave: Chave, dados: Bytes): Promise<ArrayBuffer>;
}

export const web = globalThis as unknown as {
  crypto: { subtle: Subtle; getRandomValues(bytes: Bytes): Bytes };
  TextEncoder: new () => { encode(texto: string): Bytes };
  URL: new (url: string) => { origin: string };
  AbortSignal: { timeout(ms: number): Sinal };
  atob(valor: string): string;
  btoa(valor: string): string;
  fetch: Buscar;
};

/** Chama o `fetch` sem perder o `this` (os Workers exigem). */
export const buscarPadrao: Buscar = (url, pedido) => web.fetch(url, pedido);
