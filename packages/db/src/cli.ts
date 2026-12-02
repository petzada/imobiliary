/// <reference types="node" />
// `pnpm db:migrate`, `pnpm db:rollback [--steps=N | --all]` e `pnpm db:logins [--rotate]`.
import { parseArgs } from 'node:util';
import { resolveDatabaseUrl } from './env';
import { provisionLogins } from './logins';
import { migrateUp, rollback } from './migrator';

async function main() {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2).filter((arg) => arg !== '--'),
    options: { steps: { type: 'string' }, all: { type: 'boolean' }, rotate: { type: 'boolean' } },
    allowPositionals: true,
  });
  const command = positionals[0];
  if (command === 'logins') {
    const keys = await provisionLogins(resolveDatabaseUrl(), { rotate: values.rotate });
    console.log(`.dev.vars: ${keys.length} string(s) gravada(s). ${keys.join(', ')}`);
    return;
  }
  if (command !== 'migrate' && command !== 'rollback') {
    throw new Error('Use: cli.ts migrate | rollback [--steps=N | --all] | logins [--rotate]');
  }
  const steps = values.all ? 'all' : Number(values.steps ?? 1);
  if (steps !== 'all' && !(Number.isInteger(steps) && steps > 0)) {
    throw new Error('--steps precisa ser um número inteiro maior que zero.');
  }
  const url = resolveDatabaseUrl();
  // Só o nome do banco: a string de conexão tem a senha.
  const database = new URL(url).pathname.slice(1);
  const tags = command === 'migrate' ? await migrateUp(url) : await rollback(url, steps);
  const verb = command === 'migrate' ? 'aplicada(s)' : 'desfeita(s)';
  console.log(`Banco ${database}: ${tags.length} migração(ões) ${verb}. ${tags.join(', ')}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
