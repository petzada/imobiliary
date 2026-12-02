import { describe, expect, it } from 'vitest';
import { isPublishableKey, isVersioned } from '../src/names';
import { parseRange, resolveRange } from '../src/range';
import { parseRoute } from '../src/routes';

describe('nomes', () => {
  it.each(['3547809-predios.2026-12', '3547809-dem.v0', 'base.2026-12-02', 'base.2026-12-b'])(
    '%s é versionado',
    (name) => expect(isVersioned(name)).toBe(true),
  );

  it.each(['brasil-base', '3547809-predios', 'base-2026', 'base.2026-12.novo'])(
    '%s não é versionado',
    (name) => expect(isVersioned(name)).toBe(false),
  );

  it('publica só .pmtiles e coverage.json', () => {
    expect(isPublishableKey('coverage.json')).toBe(true);
    expect(isPublishableKey('a.2026-12.pmtiles')).toBe(true);
    expect(isPublishableKey('outro.json')).toBe(false);
    expect(isPublishableKey('.oculto.pmtiles')).toBe(false);
    expect(isPublishableKey('com espaço.pmtiles')).toBe(false);
  });
});

describe('rotas', () => {
  it('reconhece tile com e sem extensão', () => {
    const tile = { kind: 'tile', archive: 'a.v1', z: 14, x: 1, y: 2 };
    expect(parseRoute('/a.v1/14/1/2')).toEqual({ ...tile, ext: '' });
    expect(parseRoute('/a.v1.pmtiles/14/1/2.mvt')).toEqual({ ...tile, ext: '.mvt' });
  });

  it('recusa tile fora da grade e caminhos estranhos', () => {
    expect(parseRoute('/a/1/2/0')).toEqual({ kind: 'invalid' });
    expect(parseRoute('/a/27/0/0')).toEqual({ kind: 'invalid' });
    expect(parseRoute('/')).toBeNull();
    expect(parseRoute('/fotos/a.pmtiles')).toBeNull();
    expect(parseRoute('/a%2Fb.pmtiles')).toBeNull();
    expect(parseRoute('/segredo.txt')).toBeNull();
  });
});

describe('range', () => {
  const resolve = (header: string) => {
    const spec = parseRange(header);
    return spec && resolveRange(spec, 100);
  };

  it('recorta no tamanho do arquivo', () => {
    expect(resolve('bytes=0-16383')).toEqual({ offset: 0, length: 100 });
    expect(resolve('bytes=90-')).toEqual({ offset: 90, length: 10 });
    expect(resolve('bytes=-10')).toEqual({ offset: 90, length: 10 });
    expect(resolve('bytes=100-')).toBeNull();
  });

  it('ignora o que não é um intervalo único', () => {
    for (const header of ['bytes=0-1,4-5', 'bytes=5-1', 'bytes=-', 'items=0-1']) {
      expect(parseRange(header)).toBeNull();
    }
  });
});
