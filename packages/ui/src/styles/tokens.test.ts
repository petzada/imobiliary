import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(import.meta.dirname, 'tokens.css'), 'utf8');
const fonts = readFileSync(join(import.meta.dirname, 'fonts.css'), 'utf8');

function token(name: string): string {
  const match = new RegExp(`--${name}:\\s*([^;]+);`).exec(css);
  if (!match?.[1]) throw new Error(`token --${name} não existe`);
  return match[1].trim();
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r = 0, g = 0, b = 0] = channels.map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi = 0, lo = 0] = [luminance(token(a)), luminance(token(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('tokens', () => {
  it('traz os valores do DESIGN.md', () => {
    expect(token('color-bg')).toBe('#fefefe');
    expect(token('color-surface')).toBe('#ffffff');
    expect(token('color-ink')).toBe('#000000');
    expect(token('color-text-secondary')).toBe('#666666');
    expect(token('color-action')).toBe('#0096f7');
    expect(token('color-evergreen')).toBe('#375033');
    expect(token('radius-md')).toBe('12px');
    expect(token('radius-lg')).toBe('18px');
    expect(token('radius-pill')).toBe('24px');
    expect(token('font-weight-light')).toBe('300');
  });

  // RNF-41: 4,5:1 em textos.
  it.each([
    ['color-ink', 'color-bg'],
    ['color-text-secondary', 'color-bg'],
    ['color-text-secondary', 'color-surface'],
    ['color-on-action', 'color-action'],
    ['color-danger', 'color-bg'],
    ['color-danger', 'color-surface'],
    ['color-evergreen', 'color-surface'],
  ])('%s sobre %s tem contraste de texto 4,5:1', (fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  // WCAG 1.4.11: 3:1 em contornos de controles, seleção e foco.
  it.each([
    ['color-action', 'color-surface'],
    ['color-border-control', 'color-surface'],
    ['color-ink', 'color-action'],
  ])('%s sobre %s tem contraste de componente 3:1', (fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(3);
  });

  it('desliga as durações com prefers-reduced-motion', () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce\)[^}]*{[^}]*--duration-base: 0ms/);
  });
});

describe('fonte', () => {
  it('serve os pesos 300 a 600 em woff2 local com font-display: swap', () => {
    for (const weight of [300, 400, 500, 600]) {
      expect(fonts).toContain(`url('../fonts/plus-jakarta-sans-latin-${weight}-normal.woff2')`);
    }
    expect(fonts.match(/font-display: swap/g)).toHaveLength(4);
    expect(fonts).not.toMatch(/https?:/);
  });
});
