import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { contrast, PALETTE, SURFACES, TEXT, TOKENS, tone } from './palette';

const css = readFileSync(new URL('../../../ui/src/styles/tokens.css', import.meta.url), 'utf8');

describe('paleta do mapa', () => {
  it('parte dos tokens do design system, com o mesmo valor', () => {
    for (const [name, value] of Object.entries(TOKENS)) {
      expect(css).toContain(`--color-${name}: ${value};`);
    }
  });

  it('um tom guarda a matiz do token', () => {
    expect(tone('evergreen', 0.257, 0.22)).toBe(TOKENS.evergreen);
    expect(tone('action', 0.484, 1)).toBe(TOKENS.action);
    expect(tone('danger', 1, 0.5)).toBe(TOKENS.surface);
  });

  it('calcula o contraste do WCAG', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#ffffff', '#767676')).toBeCloseTo(4.54, 2);
    expect(contrast(TOKENS.action, TOKENS.surface)).toBeCloseTo(3.1, 1);
  });

  it('todo rótulo tem 4,5:1 ou mais sobre o halo e sobre qualquer superfície (RNF-41)', () => {
    for (const [label, color] of Object.entries(TEXT)) {
      for (const [surface, back] of Object.entries({ halo: PALETTE.halo, ...SURFACES })) {
        expect(contrast(color, back), `${label} sobre ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
