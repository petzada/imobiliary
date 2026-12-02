import { describe, expect, it } from 'vitest';

import {
  dayInSaoPaulo,
  formatArea,
  formatBRL,
  formatCep,
  formatCreci,
  formatDate,
  formatDateLong,
  formatDateTime,
  formatFloor,
  formatIptu,
  formatNearbyDistance,
  formatPhone,
  formatPrice,
  formatPricePerSquareMeter,
  formatPriceShort,
} from '../index';

/** O espaço entre valor e unidade é inseparável; nos testes vira espaço comum. */
const plain = (value: string) => value.replaceAll(' ', ' ');

describe('valores', () => {
  it('formata reais, com centavos só quando existem', () => {
    expect(formatBRL(1480000)).toBe('R$ 1.480.000');
    expect(plain(formatBRL(83.3))).toBe('R$ 83,30');
    expect(plain(formatBRL(0))).toBe('R$ 0');
    expect(plain(formatPrice(2300, 'locacao'))).toBe('R$ 2.300/mês');
  });

  it.each([
    [950, 'R$ 950'],
    [465000, 'R$ 465 mil'],
    [999499, 'R$ 999 mil'],
    [999500, 'R$ 1 mi'],
    [1480000, 'R$ 1,48 mi'],
  ])('encurta %i', (price, expected) => {
    expect(plain(formatPriceShort(price, 'venda'))).toBe(expected);
  });

  it('não encurta aluguel', () => {
    expect(plain(formatPriceShort(3900, 'locacao'))).toBe('R$ 3.900/mês');
  });

  it('formata área e preço por m²', () => {
    expect(plain(formatArea(68.5))).toBe('68,5 m²');
    expect(plain(formatArea(1250))).toBe('1.250 m²');
    expect(plain(formatPricePerSquareMeter(465000, 68, 'venda'))).toBe('R$ 6.838/m²');
  });

  it('mostra o IPTU anual e o equivalente mensal', () => {
    const iptu = formatIptu(1000);
    expect([plain(iptu.anual), plain(iptu.mensal)]).toEqual(['R$ 1.000/ano', 'R$ 83,33/mês']);
    expect(plain(formatIptu(1320).mensal)).toBe('R$ 110/mês');
  });

  it.each([
    [422, '420 m linha reta'],
    [500, '500 m linha reta'],
    [1240, '1,2 km linha reta'],
    [1250, '1,25 km linha reta'],
    [997, '1 km linha reta'],
  ])('rotula a distância de %i m', (meters, expected) => {
    expect(plain(formatNearbyDistance(meters))).toBe(expected);
  });
});

describe('datas no fuso de São Paulo', () => {
  // 02h UTC do dia 2 ainda é dia 1º em São Paulo.
  const instant = '2026-12-02T02:30:00Z';

  it('converte o instante', () => {
    expect(formatDate(instant)).toBe('01/12/2026');
    expect(formatDateTime(instant)).toBe('01/12/2026 23:30');
    expect(formatDateTime(new Date('2026-12-02T03:00:00Z'))).toBe('02/12/2026 00:00');
    expect(dayInSaoPaulo(new Date(instant))).toBe('2026-12-01');
  });

  it('não desloca um dia civil', () => {
    expect(formatDate('2026-12-02')).toBe('02/12/2026');
    expect(formatDateLong('2026-12-02')).toBe('quarta-feira, 2 de dezembro');
    expect(dayInSaoPaulo('2026-12-02')).toBe('2026-12-02');
  });

  it('recusa data inválida', () => {
    expect(() => formatDate('ontem')).toThrow(RangeError);
  });
});

describe('contatos e endereço', () => {
  it('formata telefone, CEP, CRECI e andar', () => {
    expect(formatPhone('11912345678')).toBe('(11) 91234-5678');
    expect(formatPhone('1144332211')).toBe('(11) 4433-2211');
    expect(formatCep('09015000')).toBe('09015-000');
    expect(formatCreci({ uf: 'SP', numero: '123456', tipo: 'J' })).toBe('CRECI-SP 123456-J');
    expect(formatFloor(9, 12)).toBe('9º de 12');
    expect(formatFloor(0, null)).toBe('Térreo');
    expect(formatFloor(null, 2)).toBe('2 pavimentos');
    expect(formatFloor(null, null)).toBeNull();
  });
});
