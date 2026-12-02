/// <reference types="node" />
// `pnpm db:load-geo <{ibge}-geo.json>... [--reemitir]`: carga do entorno (E04-05) no banco da
// `DATABASE_JOBS_URL`.
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Client } from 'pg';
import { createDatabase } from './client';
import { directConnectionString, mainRepositoryRoot, resolveJobsUrl, workspaceRoot } from './env';
import { loadMapData, parseMapData, type PublishPoiUpdated } from './map-data';

type Env = Record<string, string | undefined>;
// O pnpm troca o cwd para a pasta do pacote: caminho relativo parte de onde se chamou.
const fromCaller = (env: Env, path: string) => resolve(env.INIT_CWD ?? process.cwd(), path);

export function localQueuePath(env: Env = process.env, root = workspaceRoot) {
  const cache = env.PIPELINE_CACHE
    ? fromCaller(env, env.PIPELINE_CACHE)
    : join(mainRepositoryRoot(root) ?? root, 'pipeline', '.cache');
  return join(cache, 'filas', 'poi.updated.ndjson');
}

/** Sem fila na máquina (ADR 0002): cada mensagem vira uma linha de um arquivo no cache. */
export function fileQueue(path: string): PublishPoiUpdated {
  return async (message) => {
    await mkdir(dirname(path), { recursive: true });
    await appendFile(path, `${JSON.stringify(message)}\n`);
  };
}

export async function loadGeoCommand(files: string[], republish: boolean) {
  if (!files.length) throw new Error('Informe os arquivos {ibge}-geo.json do pipeline.');
  const started = Date.now();
  // Todos conferidos antes de escrever o primeiro.
  const datasets = await Promise.all(
    files.map(async (file) =>
      parseMapData(JSON.parse(await readFile(fromCaller(process.env, file), 'utf8'))),
    ),
  );
  const url = directConnectionString(resolveJobsUrl());
  const queue = localQueuePath();
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const done = await loadMapData(createDatabase(client), datasets, {
      publish: fileQueue(queue),
      republish,
    });
    for (const town of done.municipios) {
      const changed = Object.entries(town.mudou).flatMap(([table, yes]) => (yes ? [table] : []));
      console.log(
        `${town.codigoIbge}: ${town.pois} pontos de interesse, ${town.ruas} trechos de rua, ` +
          `${town.bairros} bairros (${changed.length ? `mudou: ${changed.join(', ')}` : 'sem mudança'})`,
      );
    }
    console.log(`Nível "rua" recalculado em ${done.imoveisNivelRua} imóvel(is).`);
    console.log(`Eventos poi.updated: ${queue}`);
    console.log(
      `Banco ${new URL(url).pathname.slice(1)}: pronto em ${((Date.now() - started) / 1000).toFixed(1)} s.`,
    );
  } finally {
    await client.end();
  }
}
