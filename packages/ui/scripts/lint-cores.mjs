// Regra de lint do E03-01: nenhuma cor literal fora de tokens.css.
// Uso: node scripts/lint-cores.mjs [pastas...] (padrão: src e .ladle).
// Outros pacotes podem apontar para as próprias pastas.
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const EXTENSIONS = new Set(['.css', '.ts', '.tsx', '.mjs', '.js', '.jsx']);
const ALLOWED = /(^|[\\/])tokens\.css$|\.test\.[a-z]+$/;
const NAMED =
  'white|black|red|blue|green|gray|grey|orange|yellow|purple|pink|silver|navy|teal|brown|gold';
const RULES = [
  { name: 'hexadecimal', regex: /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/i },
  { name: 'função de cor', regex: /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i },
  { name: 'cor nomeada', regex: new RegExp(`:\\s*(?:${NAMED})\\s*[;}!]`, 'i'), cssOnly: true },
];

/** Devolve as violações de um texto: [{ line, rule, text }]. */
export function findColorLiterals(source, { css = false } = {}) {
  const found = [];
  source.split('\n').forEach((text, index) => {
    for (const rule of RULES) {
      if (rule.cssOnly && !css) continue;
      if (rule.regex.test(text))
        found.push({ line: index + 1, rule: rule.name, text: text.trim() });
    }
  });
  return found;
}

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== 'dist') yield* walk(path);
    } else if (EXTENSIONS.has(extname(entry.name)) && !ALLOWED.test(path)) {
      yield path;
    }
  }
}

export function lintColors(dirs) {
  return dirs.flatMap((dir) =>
    [...walk(dir)].flatMap((file) =>
      findColorLiterals(readFileSync(file, 'utf8'), { css: file.endsWith('.css') }).map((v) => ({
        file,
        ...v,
      })),
    ),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dirs = process.argv.length > 2 ? process.argv.slice(2) : ['src', '.ladle'];
  const violations = lintColors(dirs);
  for (const v of violations) {
    console.error(`${relative('.', v.file)}:${v.line} cor literal (${v.rule}): ${v.text}`);
  }
  if (violations.length > 0) {
    console.error(`\n${violations.length} cor(es) literal(is). Use os tokens de tokens.css.`);
    process.exit(1);
  }
}
