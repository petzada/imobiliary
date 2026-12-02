// Par de chaves VAPID do Web Push (E09-05), gravado no `.dev.vars` da raiz, que não é
// versionado. Nunca imprime as chaves. Em produção: `wrangler secret put` (docs/runbook.md).
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const RAIZ = join(import.meta.dirname, '../../../.dev.vars');

export async function gerarVapid() {
  const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const publica = await crypto.subtle.exportKey('raw', par.publicKey);
  const { d } = await crypto.subtle.exportKey('jwk', par.privateKey);
  return {
    VAPID_PUBLIC_KEY: Buffer.from(publica).toString('base64url'),
    VAPID_PRIVATE_KEY: String(d),
  };
}

/** Não troca chaves existentes: isso derrubaria as inscrições já feitas. */
export async function gravarVapid(arquivo = RAIZ) {
  const atual = existsSync(arquivo) ? readFileSync(arquivo, 'utf8') : '';
  const lidas = parseEnv(atual);
  if (lidas.VAPID_PUBLIC_KEY && lidas.VAPID_PRIVATE_KEY) return false;
  if (lidas.VAPID_PUBLIC_KEY || lidas.VAPID_PRIVATE_KEY) {
    throw new Error('O .dev.vars tem só uma das chaves VAPID: apague-a e gere o par de novo.');
  }
  const linhas = Object.entries(await gerarVapid()).map(([nome, valor]) => `${nome}=${valor}`);
  appendFileSync(arquivo, `${atual && !atual.endsWith('\n') ? '\n' : ''}${linhas.join('\n')}\n`);
  return true;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const gravou = await gravarVapid();
  console.log(gravou ? 'Chaves VAPID gravadas no .dev.vars.' : 'O .dev.vars já tem chaves VAPID.');
}
