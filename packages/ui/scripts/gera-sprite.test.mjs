import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { PIN_NAMES, PIN_SIZE, pinImage } from '../src/pins.ts';
import { buildSprite, writeSprite } from './gera-sprite.mjs';

const dir = mkdtempSync(join(tmpdir(), 'sprite-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Largura e altura lidas do cabeçalho IHDR do PNG. */
const pngSize = (png) => [png.readUInt32BE(16), png.readUInt32BE(20)];

describe('sprite de pins', () => {
  it.each([1, 2])('escala %i: cada pin cabe na imagem, sem sobreposição', (pixelRatio) => {
    const { json, png } = buildSprite(pixelRatio);
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    const [width, height] = pngSize(png);
    expect(Object.keys(json).sort()).toEqual([...PIN_NAMES].sort());
    const seen = new Set();
    for (const cell of Object.values(json)) {
      expect(cell).toMatchObject({
        width: PIN_SIZE * pixelRatio,
        height: PIN_SIZE * pixelRatio,
        pixelRatio,
      });
      expect(cell.x + cell.width).toBeLessThanOrEqual(width);
      expect(cell.y + cell.height).toBeLessThanOrEqual(height);
      seen.add(`${cell.x},${cell.y}`);
    }
    expect(seen.size).toBe(PIN_NAMES.length);
  });

  it('grava pins.json/png e as versões @2x com os nomes que o MapLibre pede', () => {
    const files = writeSprite(dir).map((file) => file.slice(dir.length + 1));
    expect(files).toEqual(['pins.json', 'pins.png', 'pins@2x.json', 'pins@2x.png']);
    const json = JSON.parse(readFileSync(join(dir, 'pins@2x.json'), 'utf8'));
    expect(json['casa-venda'].pixelRatio).toBe(2);
    expect(pngSize(readFileSync(join(dir, 'pins@2x.png')))).toEqual(
      pngSize(readFileSync(join(dir, 'pins.png'))).map((side) => side * 2),
    );
  });

  it('pinImage devolve o nome com o prefixo do sprite', () => {
    expect(pinImage('apartamento', 'locacao')).toBe('pins:apartamento-locacao');
  });
});
