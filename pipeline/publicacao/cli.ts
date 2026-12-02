// `pnpm mapa publicar {ibge}...|--abc [--rotulo v0] | rollback [--para id] | historico |
// limpar [--simular] | sincronizar`. Opções comuns: `--persist-to <pasta>` e `--sem-banco`.
import { parseArgs } from 'node:util';
import { createDatabase } from '@imobiliary/db';
import { directConnectionString, resolveJobsUrl } from '@imobiliary/db/env';
import { localR2Dir } from '@imobiliary/db/seed/local-r2';
import { log } from '@imobiliary/observability';
import { Client } from 'pg';
import { pipelineCache } from './ambiente';
import { openLocalStore, type MapStore } from './armazenamento';
import { syncCoverage } from './cobertura';
import { MANIFEST_KEY, parseManifest } from './manifesto';
import { readPackage } from './pacotes';
import { cleanup, publish, readHistory, rollback, type Publication } from './publicar';

const ABC = ['3547809', '3548708', '3548807', '3513801', '3529401', '3543303', '3544103'];
const USAGE =
  'Use: publicar <ibge>...|--abc [--rotulo r] | rollback [--para id] | historico | limpar [--simular] | sincronizar';

async function updateDatabase(manifest: string, previous: string | null) {
  const client = new Client({ connectionString: directConnectionString(resolveJobsUrl()) });
  await client.connect();
  try {
    const done = await syncCoverage(
      createDatabase(client),
      parseManifest(manifest),
      previous ? parseManifest(previous) : null,
    );
    console.log(
      `municipality_coverage: ${done.publicados} publicados, ${done.despublicados} despublicados`,
    );
  } finally {
    await client.end();
  }
}

async function run(store: MapStore, command: string, codes: string[], options: Options) {
  const finish = async ({ id, manifesto, anterior, publicados }: Publication) => {
    if (id === null) {
      console.log('Nada a publicar: o que está no ar já é isto.');
    } else {
      console.log(`${MANIFEST_KEY} no ar (${id}): ${publicados.length} municípios.`);
    }
    if (manifesto && !options.skipDatabase) await updateDatabase(manifesto, anterior);
  };
  if (command === 'publicar') {
    if (!codes.length) throw new Error('Informe os códigos IBGE ou --abc.');
    const packages = codes.map((code) => readPackage(pipelineCache(), code));
    await finish(await publish(store, packages, { label: options.label, log: console.log }));
  } else if (command === 'rollback') {
    await finish(await rollback(store, { to: options.to }));
  } else if (command === 'historico') {
    const live = (await store.read(MANIFEST_KEY))?.text;
    for (const entry of await readHistory(store)) {
      const towns = parseManifest(entry.manifesto).municipios;
      const versions = [...new Set(towns.map((town) => town.versao))].join(', ');
      const mark = entry.manifesto === live ? '  <- no ar' : '';
      console.log(`${entry.id}  ${entry.acao}  ${towns.length} municípios  ${versions}${mark}`);
    }
  } else if (command === 'limpar') {
    const keys = await cleanup(store, { dryRun: options.dryRun });
    console.log(`${options.dryRun ? 'Sairiam' : 'Apagados'}: ${keys.length}`);
    for (const key of keys) console.log(`  ${key}`);
  } else if (command === 'sincronizar') {
    const live = await store.read(MANIFEST_KEY);
    if (!live) throw new Error('Não há coverage.json publicado.');
    await updateDatabase(live.text, null);
  } else {
    throw new Error(USAGE);
  }
}

interface Options {
  label?: string;
  to?: string;
  dryRun?: boolean;
  skipDatabase?: boolean;
}

async function main() {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2).filter((arg) => arg !== '--'),
    options: {
      abc: { type: 'boolean' },
      rotulo: { type: 'string' },
      para: { type: 'string' },
      simular: { type: 'boolean' },
      'sem-banco': { type: 'boolean' },
      'persist-to': { type: 'string' },
    },
    allowPositionals: true,
  });
  const [command = '', ...named] = positionals;
  const codes = [...new Set([...named, ...(values.abc ? ABC : [])])];
  const persist = localR2Dir({ persistTo: values['persist-to'] });
  const store = await openLocalStore(persist);
  try {
    await run(store, command, codes, {
      label: values.rotulo,
      to: values.para,
      dryRun: values.simular,
      skipDatabase: values['sem-banco'],
    });
    console.log(`R2 local: ${persist}`);
  } finally {
    await store.close();
  }
}

main().catch((error: unknown) => {
  // O erro do banco pode trazer a string de conexão.
  log.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
