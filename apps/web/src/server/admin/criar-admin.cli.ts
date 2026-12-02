/// <reference types="node" />
// `pnpm --filter @imobiliary/web admin:criar --email voce@exemplo.com --nome "Seu Nome"`.
// Usa a `DATABASE_URL` (dono do banco: ambiente ou `.dev.vars`). A senha é pedida no terminal, sem
// eco, ou vem de `ADMIN_SENHA`; nunca vai para argumento, saída ou arquivo.
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { parseArgs } from 'node:util';

import { createDatabase } from '@imobiliary/db';
import { directConnectionString, resolveDatabaseUrl } from '@imobiliary/db/env';
import { Client } from 'pg';

import { criarAdmin, SENHA_MINIMA_DO_ADMIN } from './criar-admin';

function perguntarSenha(): Promise<string> {
  if (!process.stdin.isTTY) {
    return Promise.reject(new Error('Sem terminal interativo: informe a senha em ADMIN_SENHA.'));
  }
  process.stdout.write(`Senha (${SENHA_MINIMA_DO_ADMIN} caracteres ou mais): `);
  const mudo = new Writable({ write: (_parte, _codificacao, pronto) => pronto() });
  const leitor = createInterface({ input: process.stdin, output: mudo, terminal: true });
  return new Promise((resolve, reject) => {
    leitor.on('SIGINT', () => {
      leitor.close();
      reject(new Error('Cancelado.'));
    });
    leitor.question('', (senha) => {
      leitor.close();
      process.stdout.write('\n');
      resolve(senha);
    });
  });
}

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter((arg) => arg !== '--'),
    options: { email: { type: 'string' }, nome: { type: 'string' } },
  });
  if (!values.email || !values.nome) {
    throw new Error('Use: admin:criar --email <e-mail> --nome <nome>');
  }
  const url = directConnectionString(resolveDatabaseUrl());
  const senha = process.env.ADMIN_SENHA || (await perguntarSenha());
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await criarAdmin(createDatabase(client), { email: values.email, nome: values.nome, senha });
  } finally {
    await client.end();
  }
  // Só o nome do banco: a string de conexão tem a senha.
  console.log(
    `Administrador criado no banco ${new URL(url).pathname.slice(1)}. ` +
      'Entre em /admin: o primeiro acesso exige ativar a verificação em duas etapas.',
  );
}

main().catch((erro: unknown) => {
  // Erro do banco pode trazer a string de conexão ou valores: só os nossos saem por extenso.
  const nosso = erro instanceof Error && erro.constructor === Error && !('query' in erro);
  console.error(nosso ? erro.message : 'Não foi possível criar o administrador.');
  process.exitCode = 1;
});
