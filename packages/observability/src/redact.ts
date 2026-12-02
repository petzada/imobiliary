// Remove dados pessoais e segredos antes de qualquer log, erro ou evento sair do processo
// (PRD §19.6, item 8). Na dúvida, remove. Nome de pessoa em texto livre não é detectável:
// não coloque dado pessoal em mensagem de erro.

const MAX_TEXT = 8000;
const MAX_DEPTH = 6;

type Rule = readonly [RegExp, string];

const SECRETS: readonly Rule[] = [
  [
    /\b(?:postgres(?:ql)?|mysql|mariadb|rediss?|mongodb(?:\+srv)?|amqps?)(?:\+\w+)?:\/\/[^\s"'`<>]+/gi,
    '[conexao]',
  ],
  // Qualquer URL com credencial antes do host (inclui DSN).
  [/\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s/"'`<>@]+@[^\s"'`<>]+/gi, '[conexao]'],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/g, 'Bearer [segredo]'],
  [/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g, '[segredo]'],
  [
    /(?<![A-Za-z])(password|passwd|pwd|senha|secret|token|api[_-]?key|authorization|cookie)(["']?\s*[=:]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&"'}\]]+)/gi,
    '$1$2[segredo]',
  ],
  // Valor de linha repetida no erro do Postgres.
  [/(Key \([^)]*\)=)\((?:[^()]|\([^()]*\))*\)/g, '$1([removido])'],
  // O lookbehind só deixa começar no início da palavra: sem ele, texto longo sai caro.
  [/(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+(?:@|%40)(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}/gu, '[email]'],
];

/** Parâmetros de consulta que falhou (Drizzle): podem trazer qualquer coluna. */
const QUERY_PARAMS = /\bparams:[^\n]*(?:\n(?!\s+at )[^\n]*)*/g;

const NUMBERS: readonly Rule[] = [
  // Geometria do PostGIS em hexadecimal (EWKB, SRID 4326) e em texto.
  [/\b01[0-9a-f]{8}e6100000[0-9a-f]{16,}/gi, '[coordenada]'],
  [
    /(?:SRID=\d+;)?\b(?:MULTI)?(?:POINT|LINESTRING|POLYGON)(?:\s*ZM?)?\s*\([\s\d().,+-]*\)/gi,
    '[coordenada]',
  ],
  [
    /(?<![A-Za-z])(lat|latitude|lng|lon|longitude|coords?|coordinates|coordenadas?)(["']?\s*[=:]\s*)(?:\[[\s\d.,+\-[\]]*\]|["']?-?\d{1,3}(?:\.\d+)?["']?(?:\s*,\s*-?\d{1,3}\.\d+)?)/gi,
    '$1$2[coordenada]',
  ],
  [/(?<![\w.])-?\d{1,3}\.\d{4,}(?:\s*[,;/|]\s*|\s+)-?\d{1,3}\.\d{4,}(?!\w)/g, '[coordenada]'],
  [/(?<![\w.])-\d{1,3}\.\d{4,}(?!\w)/g, '[coordenada]'],
  [/(?<![\w.,])-\d{1,2},\d{5,}(?!\d)/g, '[coordenada]'],
  [/(?<![\w.])\d{3}\.\d{3}\.\d{3}-\d{2}(?!\w)/g, '[documento]'],
  // Telefone: internacional, brasileiro com DDD, celular e fixo sem DDD.
  [/(?<![\w.])\+\d(?:[\s.()-]{0,2}\d){7,14}(?!\d)/g, '[telefone]'],
  [
    /(?<![\w.])(?:55[\s.-]?)?(?:\(0?[1-9]\d\)|0?[1-9]\d)[\s.-]{0,2}(?:9[\s.-]?)?\d{4}[\s.-]?\d{4}(?!\w|\.\d)/g,
    '[telefone]',
  ],
  [/(?<![\w.-])9\d{4}[\s-]?\d{4}(?![\w-])/g, '[telefone]'],
  [/(?<![\w.-])[2-5]\d{3}-\d{4}(?![\w-])/g, '[telefone]'],
];

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const PRIVATE_USE = 0xe000;

const apply = (text: string, rules: readonly Rule[]): string =>
  rules.reduce((result, [pattern, marker]) => result.replace(pattern, marker), text);

export function redactText(text: string): string {
  let result = text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;
  if (result.includes('Failed query:')) result = result.replace(QUERY_PARAMS, 'params: [removido]');
  result = apply(result, SECRETS);
  // Identificadores não são dado pessoal, e os dígitos deles pareceriam telefone.
  const ids: string[] = [];
  result = result.replace(UUID, (id) => String.fromCharCode(PRIVATE_USE + ids.push(id) - 1));
  result = apply(result, NUMBERS);
  return ids.reduce((all, id, i) => all.replace(String.fromCharCode(PRIVATE_USE + i), id), result);
}

const SENSITIVE_WORDS: Readonly<Record<string, readonly string[]>> = {
  '[email]': ['email', 'emails', 'mail'],
  '[telefone]': ['telefone', 'telefones', 'phone', 'phones', 'whatsapp', 'celular', 'fone'],
  '[coordenada]': [
    ...['lat', 'latitude', 'lng', 'lon', 'longitude', 'coords', 'coordinates'],
    ...['coordenada', 'coordenadas', 'geom', 'geometry'],
  ],
  '[segredo]': [
    ...['password', 'passwd', 'pwd', 'senha', 'secret', 'token', 'authorization'],
    ...['cookie', 'dsn', 'credentials'],
  ],
  '[removido]': ['nome', 'cpf', 'endereco', 'contato'],
};

/** Marcador de um campo cujo nome já diz que o valor é sensível. */
function markerFor(key: string): string | undefined {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (words.at(-1) === 'id') return undefined;
  const joined = words.join('');
  if (/connectionstring|^database\w*url$/.test(joined)) return '[conexao]';
  if (joined.endsWith('apikey')) return '[segredo]';
  return Object.entries(SENSITIVE_WORDS).find(([, list]) =>
    words.some((word) => list.includes(word)),
  )?.[0];
}

/** `[lng, lat]` solto, como no GeoJSON. */
const isPosition = (list: readonly unknown[]): boolean =>
  (list.length === 2 || list.length === 3) &&
  list.every((n) => typeof n === 'number' && Math.abs(n) <= 180) &&
  list.slice(0, 2).every((n) => /\.\d{4,}$/.test(String(n))) &&
  list.slice(0, 2).some((n) => (n as number) < 0);

function walk(value: unknown, depth: number, seen: Set<object>): unknown {
  if (typeof value === 'string') return redactText(value);
  if (typeof value === 'bigint') return redactText(value.toString());
  if (typeof value === 'function' || typeof value === 'symbol') return `[${typeof value}]`;
  if (typeof value !== 'object' || value === null) return value;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (seen.has(value)) return '[ciclo]';
  if (depth >= MAX_DEPTH) return '[profundo]';
  seen.add(value);
  const next = (item: unknown) => walk(item, depth + 1, seen);
  let result: unknown;
  if (Array.isArray(value)) {
    result = isPosition(value) ? '[coordenada]' : value.map(next);
  } else if (value instanceof Map || value instanceof Set) {
    result = next([...(value as Iterable<unknown>)]);
  } else {
    const entries: [string, unknown][] = Object.entries(value);
    // `name`, `message` e `stack` de um `Error` não são enumeráveis.
    if (value instanceof Error) {
      entries.push(['name', value.name], ['message', value.message], ['stack', value.stack]);
      if (value.cause !== undefined) entries.push(['cause', value.cause]);
    }
    result = Object.fromEntries(
      entries.map(([key, item]) => {
        const marker = item == null || typeof item === 'boolean' ? undefined : markerFor(key);
        return [redactText(key), marker ?? next(item)];
      }),
    );
  }
  seen.delete(value);
  return result;
}

/** Cópia do valor sem dados pessoais nem segredos; o original não muda. */
export const redact = (value: unknown): unknown => walk(value, 0, new Set());
