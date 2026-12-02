// Cabeçalho Range com um único intervalo (RFC 9110 §14). Vários intervalos ou sintaxe
// inválida são ignorados, e o arquivo sai inteiro, como a RFC permite.

export type RangeSpec = { start: number; end?: number } | { suffix: number };

export function parseRange(header: string | null): RangeSpec | null {
  const match = /^bytes=(\d{0,15})-(\d{0,15})$/.exec(header?.trim() ?? '');
  if (!match) return null;
  const [, first, last] = match as unknown as [string, string, string];
  if (first === '') return last === '' ? null : { suffix: Number(last) };
  if (last === '') return { start: Number(first) };
  return Number(last) < Number(first) ? null : { start: Number(first), end: Number(last) };
}

/** Texto canônico do intervalo, usado na chave do cache. */
export const rangeKey = (spec: RangeSpec) =>
  'suffix' in spec ? `-${spec.suffix}` : `${spec.start}-${spec.end ?? ''}`;

/** Recorta o intervalo no tamanho do arquivo; `null` = impossível de atender (416). */
export function resolveRange(spec: RangeSpec, size: number) {
  if ('suffix' in spec) {
    const length = Math.min(spec.suffix, size);
    return length === 0 ? null : { offset: size - length, length };
  }
  if (spec.start >= size) return null;
  const end = Math.min(spec.end ?? size - 1, size - 1);
  return { offset: spec.start, length: end - spec.start + 1 };
}
