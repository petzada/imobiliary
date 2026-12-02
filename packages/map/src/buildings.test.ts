import { describe, expect, it } from 'vitest';

import { buildingFeatureId } from './buildings';

describe('id do prédio no tile', () => {
  it('são os 13 últimos dígitos hexadecimais do ID GERS, como no perfil do Planetiler', () => {
    expect(buildingFeatureId('abcdef12-3456-4789-abcd-ef0123456789')).toBe(0xdef0123456789);
    expect(buildingFeatureId('00000000-0000-4000-800f-ffffffffffff')).toBe(0xfffffffffffff);
    expect(Number.isSafeInteger(0xfffffffffffff)).toBe(true);
  });

  it('referência que não é um ID GERS não destaca nada', () => {
    expect(buildingFeatureId('demo-1361097355')).toBeNull();
    expect(buildingFeatureId('123')).toBeNull();
  });
});
