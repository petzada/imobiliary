/// <reference types="node" />
// `pnpm db:migrate`, `pnpm db:rollback [--steps=N | --all]`, `pnpm db:logins [--rotate]`,
// `pnpm db:seed [--imoveis=N] [--persist-to=<pasta>]` e `pnpm db:load-geo <arquivos> [--reemitir]`.
// Backup e restauração em `./backup/commands`; `pnpm db:local` e `pnpm db:test:neon` em
// `./testing/commands`.
import { parseArgs } from 'node:util';
import { log } from '@imobiliary/observability';
import { resolveDatabaseUrl } from './env';
import { provisionLogins } from './logins';
import { migrateUp, rollback } from './migrator';

async function seed(imoveis = '200', persistTo?: string) {
  const total = Number(imoveis);
  if (!(Number.isInteger(total) && total >= 0)) {
    throw new Error('--imoveis precisa ser um número inteiro.');
  }
  const started = Date.now();
  const url = resolveDatabaseUrl();
  // Carregado só aqui: as migrações não precisam do wrangler.
  const { localR2Dir, openLocalR2 } = await import('./seed/local-r2');
  const { seedDatabase } = await import('./seed/seed');
  const persist = localR2Dir({ persistTo });
  const storage = await openLocalR2(persist);
  try {
    const done = await seedDatabase(url, { storage, imoveisImobiliaria: total });
    console.log(
      `Banco ${new URL(url).pathname.slice(1)}: ${done.organizacoes} organizações, ` +
        `${done.imoveis} imóveis, ${done.ruas} trechos de rua, ${done.pontos} pontos de ` +
        `interesse, ${done.bairros} bairros. Vitrines: ${done.vitrines.join(', ')}.`,
    );
    console.log(`R2 local: ${persist} (${done.fotos} fotos)`);
    console.log(`Pronto em ${((Date.now() - started) / 1000).toFixed(1)} s.`);
  } finally {
    await storage.close();
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2).filter((arg) => arg !== '--'),
    options: {
      steps: { type: 'string' },
      all: { type: 'boolean' },
      rotate: { type: 'boolean' },
      imoveis: { type: 'string' },
      'persist-to': { type: 'string' },
      daily: { type: 'boolean' },
      hour: { type: 'string' },
      list: { type: 'boolean' },
      check: { type: 'boolean' },
      backup: { type: 'string' },
      database: { type: 'string' },
      reemitir: { type: 'boolean' },
      force: { type: 'boolean' },
    },
    allowPositionals: true,
  });
  const command = positionals[0];
  if (command === 'load-geo') {
    const { loadGeoCommand } = await import('./map-data-command');
    await loadGeoCommand(positionals.slice(1), values.reemitir ?? false);
    return;
  }
  if (command === 'local' || command === 'test-neon') {
    const { localCommand, testNeon } = await import('./testing/commands');
    if (command === 'test-neon') process.exitCode = await testNeon(positionals.slice(1));
    else await localCommand(positionals[1], { force: values.force });
    return;
  }
  if (command === 'logins') {
    const keys = await provisionLogins(resolveDatabaseUrl(), { rotate: values.rotate });
    console.log(`.dev.vars: ${keys.length} string(s) gravada(s). ${keys.join(', ')}`);
    return;
  }
  if (command === 'seed') {
    await seed(values.imoveis, values['persist-to']);
    return;
  }
  if (command === 'backup' || command === 'restore' || command === 'pg-tools') {
    const { backupCommand } = await import('./backup/commands');
    await backupCommand(command, values);
    return;
  }
  if (command !== 'migrate' && command !== 'rollback') {
    throw new Error(
      'Use: cli.ts migrate | rollback [--steps=N | --all] | logins [--rotate] | seed | ' +
        'backup [--daily] [--hour=N] [--list | --check] | restore [--backup=ID] [--database=NOME] | ' +
        'pg-tools | load-geo <arquivos> [--reemitir] | local start|stop|status [--force] | ' +
        'test-neon [arquivos]',
    );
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
  // O erro do banco pode trazer a string de conexão ou valores de linha.
  log.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
