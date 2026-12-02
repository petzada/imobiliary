// Regras do `coverage.json` (ADR 0003): nomes versionados, composição do manifesto, o que o
// rollback restaura e o que já pode ser apagado. Funções puras.
import { CoverageManifest } from '@imobiliary/shared/contracts';

export const MANIFEST_KEY = 'coverage.json';
export const HISTORY_PREFIX = 'historico/';
/** Versões substituídas continuam no ar por este prazo (E04-06). */
export const RETENTION_DAYS = 30;
const DAY_MS = 86_400_000;

export const KINDS = ['base', 'predios', 'dem', 'arvores'] as const;
export type Kind = (typeof KINDS)[number];
/** Arquivos que este comando publica e, vencido o prazo, apaga. Nada além disto é apagado. */
const PACKAGE_FILE = /^(\d{7}-(base|predios|dem|arvores)|brasil-base)\.[A-Za-z0-9_-]+\.pmtiles$/;

export type Entry = CoverageManifest['municipios'][number];

export interface HistoryEntry {
  /** Ordenável pelo instante. */
  id: string;
  criadoEm: string;
  acao: 'publicacao' | 'rollback';
  /** No rollback, a publicação que voltou ao ar. */
  restaura: string | null;
  /** Texto exato gravado no `coverage.json`. */
  manifesto: string;
}

export const parseManifest = (text: string) => CoverageManifest.parse(JSON.parse(text));
export const serialize = (manifest: CoverageManifest) =>
  `${JSON.stringify(CoverageManifest.parse(manifest), null, 2)}\n`;

export const fileName = (code: string, kind: Kind, version: string) =>
  `${code}-${kind}.${version}.pmtiles`;

/** Base 2D do Brasil (E04-08, D32): o campo `base` do manifesto. */
export const baseFileName = (version: string) => `brasil-base.${version}.pmtiles`;

/** `2026-12`, `2026-12-v0`, `2026-12-v0-r2`… na ordem em que são tentadas. */
export function* versionCandidates(month: string, label?: string) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error(`Mês dos dados inválido: ${month}`);
  if (label !== undefined && !/^[a-z0-9]+$/.test(label)) {
    throw new Error('O rótulo aceita só letras minúsculas e números.');
  }
  const first = label ? `${month}-${label}` : month;
  yield first;
  for (let n = 2; n < 100; n += 1) yield `${first}-r${n}`;
}

export const filesOf = (manifest: CoverageManifest): string[] => [
  ...(manifest.base ? [manifest.base] : []),
  ...manifest.municipios.flatMap((town) => KINDS.flatMap((kind) => town.arquivos[kind] ?? [])),
];

/**
 * Manifesto novo: os municípios publicados agora substituem os de mesmo código; os demais ficam,
 * assim como a base do Brasil quando `base` não vem. As atribuições antigas só continuam enquanto
 * sobrar algo antigo.
 */
export function compose(
  current: CoverageManifest | null,
  published: readonly Entry[],
  attributions: readonly string[],
  now: Date,
  base?: string,
): CoverageManifest {
  const replaced = new Set(published.map((town) => town.codigoIbge));
  const kept = current?.municipios.filter((town) => !replaced.has(town.codigoIbge)) ?? [];
  const inherited = kept.length || current?.base ? (current?.atribuicoes ?? []) : [];
  return {
    geradoEm: now.toISOString(),
    atribuicoes: [...new Set([...attributions, ...inherited])],
    base: base ?? current?.base ?? null,
    municipios: [...kept, ...published].sort((a, b) => a.codigoIbge.localeCompare(b.codigoIbge)),
  };
}

export const historyId = (now: Date) => now.toISOString().replace(/\D/g, '');
export const historyKey = (id: string) => `${HISTORY_PREFIX}${id}.json`;

/** Publicação que o rollback deve restaurar: a anterior à que está no ar (ou a pedida). */
export function rollbackTarget(
  history: readonly HistoryEntry[],
  current: string,
  requested?: string,
): HistoryEntry {
  const ordered = [...history].sort((a, b) => a.id.localeCompare(b.id));
  const publications = ordered.filter((entry) => entry.acao === 'publicacao');
  if (requested) {
    const found = publications.find((entry) => entry.id === requested);
    if (!found) throw new Error(`Não há publicação ${requested} no histórico.`);
    return found;
  }
  const live = ordered.findLast((entry) => entry.manifesto === current);
  if (!live) throw new Error('O manifesto no ar não está no histórico: use --para <id>.');
  // Voltar duas vezes anda duas publicações para trás, em vez de alternar entre as duas últimas.
  const effective = live.restaura ?? live.id;
  const previous = publications.findLast((entry) => entry.id < effective);
  if (!previous) throw new Error('Não há publicação anterior para restaurar.');
  return previous;
}

export interface StoredObject {
  key: string;
  uploaded: Date;
}

/**
 * O que já pode ser apagado: arquivos de pacote fora do ar há mais de 30 dias (contados de quando
 * o último manifesto que os citava deixou de valer) e as entradas de histórico vencidas junto.
 */
export function expired(
  objects: readonly StoredObject[],
  history: readonly HistoryEntry[],
  current: CoverageManifest | null,
  now: Date,
): string[] {
  const limit = now.getTime() - RETENTION_DAYS * DAY_MS;
  const ordered = [...history].sort((a, b) => a.id.localeCompare(b.id));
  const lastLive = new Map<string, number>();
  const oldEntries: string[] = [];
  ordered.forEach((entry, i) => {
    const next = ordered[i + 1];
    const until = next ? Date.parse(next.criadoEm) : now.getTime();
    for (const file of filesOf(parseManifest(entry.manifesto))) {
      lastLive.set(file, Math.max(until, lastLive.get(file) ?? 0));
    }
    if (next && until < limit) oldEntries.push(historyKey(entry.id));
  });
  const live = new Set(current ? filesOf(current) : []);
  const oldFiles = objects.filter(
    ({ key, uploaded }) =>
      PACKAGE_FILE.test(key) && !live.has(key) && (lastLive.get(key) ?? uploaded.getTime()) < limit,
  );
  return [...oldFiles.map((object) => object.key), ...oldEntries];
}
