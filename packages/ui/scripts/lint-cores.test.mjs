import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findColorLiterals, lintColors } from './lint-cores.mjs';

describe('lint de cores literais', () => {
  it.each([
    ['color: #0096f7;', 'hexadecimal'],
    ['border: 1px solid #fff;', 'hexadecimal'],
    ['background: rgba(0, 0, 0, 0.04);', 'função de cor'],
    ['color: oklch(60% 0.2 240);', 'função de cor'],
    ['color: white;', 'cor nomeada'],
  ])('acusa %s', (line, rule) => {
    expect(findColorLiterals(line, { css: true }).map((v) => v.rule)).toContain(rule);
  });

  it.each([
    'color: var(--color-action);',
    'background: transparent;',
    'color: currentColor;',
    'white-space: nowrap;',
    'grid-template-columns: repeat(3, 1fr);',
  ])('aceita %s', (line) => {
    expect(findColorLiterals(line, { css: true })).toEqual([]);
  });

  it('acusa cor em estilo inline de componente', () => {
    expect(findColorLiterals("<div style={{ color: '#000' }} />")).toHaveLength(1);
  });

  it('o pacote não tem cor literal fora de tokens.css', () => {
    const root = join(import.meta.dirname, '..');
    expect(lintColors([join(root, 'src'), join(root, '.ladle')])).toEqual([]);
  });
});
