// Prazo de 1 dia útil da validação do CRECI (D24), no horário de São Paulo (UTC−3).
import { describe, expect, it } from 'vitest';

import { creciAtrasado, prazoDoCreci } from '../src/creci';

const emSaoPaulo = (dataHora: string) => new Date(`${dataHora}-03:00`);

describe('prazo de 1 dia útil', () => {
  // 30/11/2026 é segunda-feira.
  it.each([
    ['segunda à tarde', '2026-11-30T15:00:00', '2026-12-01T15:00:00'],
    ['quinta tarde da noite', '2026-12-03T23:30:00', '2026-12-04T23:30:00'],
    ['sexta à tarde: vence segunda', '2026-12-04T15:00:00', '2026-12-07T15:00:00'],
    ['sexta à meia-noite', '2026-12-04T00:00:00', '2026-12-07T00:00:00'],
    ['sábado: conta a partir de segunda', '2026-12-05T10:00:00', '2026-12-08T00:00:00'],
    ['domingo à noite', '2026-12-06T22:00:00', '2026-12-08T00:00:00'],
    // 00:30 de sábado em UTC ainda é sexta em São Paulo.
    ['sexta à noite, já sábado em UTC', '2026-12-04T21:30:00', '2026-12-07T21:30:00'],
  ])('%s', (_caso, entrada, prazo) => {
    expect(prazoDoCreci(emSaoPaulo(entrada))).toEqual(emSaoPaulo(prazo));
  });

  it('atrasa só depois do prazo', () => {
    const entrada = emSaoPaulo('2026-11-30T15:00:00');
    expect(creciAtrasado(entrada, emSaoPaulo('2026-12-01T15:00:00'))).toBe(false);
    expect(creciAtrasado(entrada, emSaoPaulo('2026-12-01T15:00:01'))).toBe(true);
  });
});
