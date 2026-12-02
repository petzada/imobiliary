/// <reference types="node" />
// Logins de banco: usuários com senha, membros dos papéis criados pelas migrações. Senhas são
// geradas aqui e nunca versionadas.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { Client, escapeIdentifier, escapeLiteral } from 'pg';
import { DB_ROLES } from './access';
import { directConnectionString } from './env';

export type LoginKind = 'app' | 'auth' | 'jobs' | 'admin';

// O sufixo garante as classes de caracteres que o Neon exige.
export const generatePassword = () => `${randomBytes(24).toString('base64url')}-aZ9`;

export function loginUrl(baseUrl: string, name: string, password: string): string {
  const url = new URL(baseUrl);
  url.username = name;
  url.password = password;
  return url.toString();
}

export async function roleExists(client: Client, name: string) {
  const { rowCount } = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [name]);
  return rowCount === 1;
}

/** Cria o login (ou troca a senha) e o põe no papel. `client` precisa ser o dono do banco. */
export async function saveLogin(
  client: Client,
  login: { name: string; kind: LoginKind; password: string; validUntil?: Date },
) {
  const name = escapeIdentifier(login.name);
  const until = login.validUntil
    ? ` VALID UNTIL ${escapeLiteral(login.validUntil.toISOString())}`
    : '';
  const secret = `LOGIN PASSWORD ${escapeLiteral(login.password)}${until}`;
  if (await roleExists(client, login.name)) {
    await client.query(`ALTER ROLE ${name} ${secret}`);
    await client.query(`GRANT ${DB_ROLES[login.kind]} TO ${name}`);
  } else {
    await client.query(`CREATE ROLE ${name} ${secret} IN ROLE ${DB_ROLES[login.kind]}`);
  }
}

const KINDS: LoginKind[] = ['app', 'auth', 'jobs', 'admin'];
const variable = (kind: LoginKind) => `DATABASE_${kind.toUpperCase()}_URL`;

/**
 * `pnpm db:logins [--rotate]`: gera os logins `imobiliary_login_*` e grava as strings no
 * `.dev.vars` (ignorado pelo git). Papéis são do servidor: trocar a senha invalida as cópias.
 */
export async function provisionLogins(
  ownerUrl: string,
  {
    rotate = false,
    root = resolve(import.meta.dirname, '../../..'),
    prefix = 'imobiliary_login_',
  } = {},
): Promise<string[]> {
  const file = join(root, '.dev.vars');
  let content = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const client = new Client({ connectionString: directConnectionString(ownerUrl) });
  await client.connect();
  const written: string[] = [];
  try {
    for (const kind of KINDS) {
      const key = variable(kind);
      if (!rotate && parseEnv(content)[key]) continue;
      const name = `${prefix}${kind}`;
      if (!rotate && (await roleExists(client, name))) {
        throw new Error(
          `O login ${name} já existe e ${key} não está no .dev.vars. Copie a linha de quem o ` +
            'criou ou use --rotate (as cópias antigas param de funcionar).',
        );
      }
      const password = generatePassword();
      await saveLogin(client, { name, kind, password });
      const lines = content.split('\n').filter((line) => !line.startsWith(`${key}=`));
      content = `${lines.join('\n').trimEnd()}\n${key}=${loginUrl(ownerUrl, name, password)}\n`;
      // Grava a cada login: uma falha no meio não perde senha já trocada.
      writeFileSync(file, content);
      written.push(key);
    }
  } finally {
    await client.end();
  }
  return written;
}
