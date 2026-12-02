// Do recorte à publicação (E04-01 a E04-06) para os municípios pedidos, medindo cada passo.
// Uso: pnpm mapa:rodar {ibge}... | --abc [--vizinhos ibge,...] [--rotulo v0] [--offline] [--force]
//      [--sem-banco] [--sem-publicar]
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const pipeline = import.meta.dirname;
export const ABC = ['3547809', '3548708', '3548807', '3513801', '3529401', '3543303', '3544103'];

/** O mesmo cache dos passos em Python (`lib/cache.py`). */
function cacheDir(env = process.env) {
  if (env.PIPELINE_CACHE) return resolve(env.INIT_CWD ?? process.cwd(), env.PIPELINE_CACHE);
  const gitDir = execFileSync(
    'git',
    ['-C', pipeline, 'rev-parse', '--path-format=absolute', '--git-common-dir'],
    { encoding: 'utf8' },
  );
  return join(dirname(gitDir.trim()), 'pipeline', '.cache');
}

/** Os passos na ordem das dependências, cada um idempotente: `[nome, argumentos do node]`. */
export function steps({
  codes,
  cache,
  tsx,
  neighbors = [],
  label,
  offline = false,
  force = false,
  database = true,
  publish = true,
}) {
  const python = (module, extra = []) => [
    join(pipeline, 'python.mjs'),
    '-m',
    module,
    ...codes,
    ...(offline ? ['--offline'] : []),
    ...(force ? ['--force'] : []),
    ...extra,
  ];
  const around = neighbors.length ? ['--vizinhos', neighbors.join(',')] : [];
  const load = [
    tsx,
    join(pipeline, '..', 'packages', 'db', 'src', 'cli.ts'),
    'load-geo',
    ...codes.map((code) => join(cache, 'entorno', `${code}-geo.json`)),
  ];
  const release = [
    tsx,
    join(pipeline, 'publicacao', 'cli.ts'),
    'publicar',
    ...codes,
    ...(label ? ['--rotulo', label] : []),
    ...(database ? [] : ['--sem-banco']),
  ];
  return [
    ['recorte OSM (E04-01)', python('osm.extract')],
    ['prédios (E04-02)', python('predios.extract')],
    ['relevo (E04-03)', python('relevo.build')],
    ['entorno (E04-05)', python('entorno.build', around)],
    ...(database ? [['carga no banco (E04-05)', load]] : []),
    ['tiles vetoriais (E04-04)', python('vetor.build', around)],
    ...(publish ? [['publicação (E04-06)', release]] : []),
  ];
}

function main() {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2).filter((arg) => arg !== '--'),
    options: {
      abc: { type: 'boolean' },
      vizinhos: { type: 'string' },
      rotulo: { type: 'string' },
      offline: { type: 'boolean' },
      force: { type: 'boolean' },
      'sem-banco': { type: 'boolean' },
      'sem-publicar': { type: 'boolean' },
    },
    allowPositionals: true,
  });
  const codes = [...new Set([...positionals, ...(values.abc ? ABC : [])])];
  if (!codes.length || codes.some((code) => !/^\d{7}$/.test(code))) {
    throw new Error('Informe códigos IBGE de 7 dígitos ou --abc.');
  }
  const cache = cacheDir();
  const require = createRequire(import.meta.url);
  const list = steps({
    codes,
    cache,
    tsx: join(require.resolve('tsx/package.json'), '..', 'dist', 'cli.mjs'),
    neighbors: values.vizinhos?.split(',').filter(Boolean),
    label: values.rotulo,
    offline: values.offline,
    force: values.force,
    database: !values['sem-banco'],
    publish: !values['sem-publicar'],
  });
  const started = new Date();
  const timings = [];
  for (const [name, args] of list) {
    console.log(`\n== ${name}`);
    const at = Date.now();
    const done = spawnSync(process.execPath, args, { stdio: 'inherit' });
    const ok = done.status === 0;
    timings.push({ passo: name, segundos: Math.round((Date.now() - at) / 1000), ok });
    if (!ok) {
      console.error(`${name} falhou.`);
      process.exitCode = done.status ?? 1;
      break;
    }
  }
  const total = Math.round((Date.now() - started.getTime()) / 1000);
  console.log('\n| Passo | Segundos |\n|---|---|');
  for (const { passo, segundos } of timings) console.log(`| ${passo} | ${segundos} |`);
  console.log(`| total | ${total} |`);
  const report = join(cache, 'execucoes', `${started.toISOString().replace(/\D/g, '')}.json`);
  mkdirSync(dirname(report), { recursive: true });
  const options = { municipios: codes, offline: !!values.offline, force: !!values.force };
  writeFileSync(
    report,
    JSON.stringify({ inicio: started, ...options, passos: timings, segundos: total }, null, 2),
  );
  console.log(`Registro: ${report}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
