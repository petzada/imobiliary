import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { DOCS_PATH, renderDocs } from '../src/docs';

it('docs/db.md está em dia com o esquema (rode pnpm db:docs)', () => {
  expect(readFileSync(DOCS_PATH, 'utf8').replaceAll('\r\n', '\n')).toBe(renderDocs());
});
