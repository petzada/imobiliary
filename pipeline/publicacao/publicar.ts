// Publicação versionada, rollback e limpeza (E04-06, PRD §9.2 passo 7). Ordem sempre a mesma:
// arquivos novos (nunca por cima de outros), depois a troca do `coverage.json` num único `put`
// condicional, depois o histórico.
import { randomBytes } from 'node:crypto';
import { open } from 'node:fs/promises';
import { sha256File, type MapStore } from './armazenamento';
import {
  baseFileName,
  compose,
  expired,
  fileName,
  filesOf,
  HISTORY_PREFIX,
  historyId,
  historyKey,
  KINDS,
  MANIFEST_KEY,
  parseManifest,
  rollbackTarget,
  serialize,
  versionCandidates,
  type Entry,
  type HistoryEntry,
  type Kind,
} from './manifesto';

/** Um município pronto para publicar: os arquivos gerados pelos passos anteriores. */
export interface MapPackage {
  codigoIbge: string;
  nome: string;
  uf: string;
  /** Oeste, sul, leste, norte. */
  bbox: [number, number, number, number];
  /** `AAAA-MM` dos dados do OSM. */
  mes: string;
  arquivos: Record<Exclude<Kind, 'arvores'>, string> & { arvores: string | null };
  atribuicoes: string[];
}

/** A base 2D do Brasil pronta para publicar (E04-08). */
export interface CountryBase {
  arquivo: string;
  /** `AAAA-MM` dos dados do OSM. */
  mes: string;
  atribuicoes: string[];
}

export interface PublishOptions {
  base?: CountryBase;
  label?: string;
  now?: Date;
  log?: (line: string) => void;
}

export interface Publication {
  /** `null` quando nada mudou. */
  id: string | null;
  manifesto: string;
  anterior: string | null;
  publicados: { codigoIbge: string; versao: string }[];
  /** Arquivo da base do Brasil que entrou nesta publicação. */
  base?: string;
}

async function ensurePmtiles(path: string) {
  const file = await open(path);
  try {
    const { buffer } = await file.read(Buffer.alloc(7), 0, 7, 0);
    if (buffer.toString() !== 'PMTiles') throw new Error(`Não é um arquivo PMTiles: ${path}`);
  } finally {
    await file.close();
  }
}

/** Sem a mesma versão para dois conteúdos: o nome é cacheado como imutável. */
async function chooseVersion(
  store: MapStore,
  month: string,
  files: readonly (readonly [name: (version: string) => string, hash: string])[],
  label?: string,
) {
  for (const version of versionCandidates(month, label)) {
    const found = await Promise.all(files.map(([name]) => store.head(name(version))));
    // Mesmo conteúdo já enviado é um envio que parou no meio: aproveita.
    if (found.every((object, i) => !object || object.sha256 === files[i]![1])) return version;
  }
  throw new Error(`Versões demais em ${month}.`);
}

/** Envia a base do Brasil se ela mudou e devolve o nome novo. */
async function uploadBase(
  store: MapStore,
  base: CountryBase,
  live: string | null,
  { label, log }: { label?: string; log: (line: string) => void },
) {
  await ensurePmtiles(base.arquivo);
  const hash = await sha256File(base.arquivo);
  if (live && (await store.head(live))?.sha256 === hash) {
    log(`Base do Brasil: nada mudou (${live})`);
    return undefined;
  }
  const key = baseFileName(await chooseVersion(store, base.mes, [[baseFileName, hash]], label));
  if (!(await store.head(key))) await store.upload(key, base.arquivo, hash);
  log(`Base do Brasil: ${key}`);
  return key;
}

/** Os arquivos no ar deste município são exatamente estes? */
async function isLive(
  store: MapStore,
  entry: Entry | undefined,
  hashes: ReadonlyMap<Kind, string>,
) {
  if (!entry) return false;
  for (const kind of KINDS) {
    const key = entry.arquivos[kind];
    const hash = hashes.get(kind);
    if (!key !== !hash) return false;
    if (key && (await store.head(key))?.sha256 !== hash) return false;
  }
  return true;
}

export async function readHistory(store: MapStore): Promise<HistoryEntry[]> {
  const keys = (await store.list(HISTORY_PREFIX)).map((object) => object.key).sort();
  const entries: HistoryEntry[] = [];
  for (const key of keys) {
    const found = await store.read(key);
    if (found) entries.push(JSON.parse(found.text) as HistoryEntry);
  }
  return entries;
}

async function record(store: MapStore, entry: Omit<HistoryEntry, 'id'>) {
  // O sufixo separa duas publicações no mesmo milissegundo sem mudar a ordem.
  const id = `${historyId(new Date(entry.criadoEm))}-${randomBytes(2).toString('hex')}`;
  await store.write(historyKey(id), JSON.stringify({ id, ...entry }), { etag: null });
  return id;
}

/** Um manifesto posto no ar por fora (o `r2:put` do E04-00) também precisa poder voltar. */
async function adopt(store: MapStore, current: string, history: readonly HistoryEntry[]) {
  if (history.some((entry) => entry.manifesto === current)) return;
  const criadoEm = new Date(parseManifest(current).geradoEm).toISOString();
  await record(store, { criadoEm, acao: 'publicacao', restaura: null, manifesto: current });
}

async function swap(store: MapStore, text: string, etag: string | null) {
  if (!(await store.write(MANIFEST_KEY, text, { etag }))) {
    throw new Error('Outra publicação trocou o coverage.json no meio: rode de novo.');
  }
}

export async function publish(
  store: MapStore,
  packages: readonly MapPackage[],
  { base, label, now = new Date(), log = () => {} }: PublishOptions = {},
): Promise<Publication> {
  const live = await store.read(MANIFEST_KEY);
  const current = live ? parseManifest(live.text) : null;
  const entries: Entry[] = [];
  for (const pack of packages) {
    const paths = KINDS.flatMap((kind) => {
      const path = pack.arquivos[kind];
      return path ? [[kind, path] as const] : [];
    });
    const hashes = new Map<Kind, string>();
    for (const [kind, path] of paths) {
      await ensurePmtiles(path);
      hashes.set(kind, await sha256File(path));
    }
    const published = current?.municipios.find((town) => town.codigoIbge === pack.codigoIbge);
    if (await isLive(store, published, hashes)) {
      log(`${pack.codigoIbge} ${pack.nome}: nada mudou (${published!.versao})`);
      continue;
    }
    const names = [...hashes].map(
      ([kind, hash]) => [(v: string) => fileName(pack.codigoIbge, kind, v), hash] as const,
    );
    const version = await chooseVersion(store, pack.mes, names, label);
    for (const [kind, path] of paths) {
      const key = fileName(pack.codigoIbge, kind, version);
      if (!(await store.head(key))) await store.upload(key, path, hashes.get(kind)!);
    }
    log(`${pack.codigoIbge} ${pack.nome}: ${paths.length} arquivos na versão ${version}`);
    const name = (kind: Kind) => fileName(pack.codigoIbge, kind, version);
    entries.push({
      codigoIbge: pack.codigoIbge,
      nome: pack.nome,
      uf: pack.uf,
      versao: version,
      bbox: pack.bbox,
      arquivos: {
        base: name('base'),
        predios: name('predios'),
        dem: name('dem'),
        arvores: pack.arquivos.arvores ? name('arvores') : null,
      },
    });
  }
  const country = base && (await uploadBase(store, base, current?.base ?? null, { label, log }));
  if (!entries.length && !country) {
    return { id: null, manifesto: live?.text ?? '', anterior: live?.text ?? null, publicados: [] };
  }

  const changed = new Set(entries.map((town) => town.codigoIbge));
  const attributions = [
    ...packages.filter((pack) => changed.has(pack.codigoIbge)),
    ...(country ? [base] : []),
  ].flatMap((source) => source.atribuicoes);
  const manifest = serialize(compose(current, entries, attributions, now, country));
  // Nunca apontar para o que não está lá.
  for (const key of filesOf(parseManifest(manifest))) {
    if (!(await store.head(key))) throw new Error(`Falta ${key} no armazenamento.`);
  }
  if (live) await adopt(store, live.text, await readHistory(store));
  await swap(store, manifest, live?.etag ?? null);
  const id = await record(store, {
    criadoEm: now.toISOString(),
    acao: 'publicacao',
    restaura: null,
    manifesto: manifest,
  });
  return {
    id,
    manifesto: manifest,
    anterior: live?.text ?? null,
    publicados: entries.map(({ codigoIbge, versao }) => ({ codigoIbge, versao })),
    base: country,
  };
}

/** Volta o `coverage.json` a uma publicação anterior, cujos arquivos ainda precisam existir. */
export async function rollback(
  store: MapStore,
  { to, now = new Date() }: { to?: string; now?: Date } = {},
): Promise<Publication> {
  const live = await store.read(MANIFEST_KEY);
  if (!live) throw new Error('Não há coverage.json publicado.');
  const target = rollbackTarget(await readHistory(store), live.text, to);
  const restored = parseManifest(target.manifesto);
  const missing: string[] = [];
  for (const key of filesOf(restored)) {
    if (!(await store.head(key))) missing.push(key);
  }
  if (missing.length) {
    throw new Error(`Rollback impossível, já foram apagados: ${missing.join(', ')}`);
  }
  const manifest = serialize({ ...restored, geradoEm: now.toISOString() });
  await swap(store, manifest, live.etag);
  const id = await record(store, {
    criadoEm: now.toISOString(),
    acao: 'rollback',
    restaura: target.id,
    manifesto: manifest,
  });
  return {
    id,
    manifesto: manifest,
    anterior: live.text,
    publicados: restored.municipios.map(({ codigoIbge, versao }) => ({ codigoIbge, versao })),
  };
}

/** Apaga o que saiu do ar há mais de 30 dias. Devolve as chaves (só lista com `dryRun`). */
export async function cleanup(store: MapStore, { now = new Date(), dryRun = false } = {}) {
  const live = await store.read(MANIFEST_KEY);
  const keys = expired(
    await store.list(),
    await readHistory(store),
    live ? parseManifest(live.text) : null,
    now,
  );
  if (!dryRun) await store.remove(keys);
  return keys;
}
