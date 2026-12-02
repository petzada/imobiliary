// Assentos da imobiliária (RF-70, D17). Sem imports de servidor: a tela faz a mesma conta.
import { MIN_SEATS_AGENCY, type MemberRole } from '@imobiliary/shared/contracts';

import { ehPapelAtivo } from '../org/papeis';

export interface Assentos {
  /** Pessoas ativas que usam o painel (dono, administradores e corretores). */
  ativos: number;
  /** O que se cobra: nunca menos que o mínimo do plano imobiliária. */
  cobrados: number;
}

export function contarAssentos(vinculos: { papel: MemberRole; ativo: boolean }[]): Assentos {
  const ativos = vinculos.filter((v) => v.ativo && ehPapelAtivo(v.papel)).length;
  return { ativos, cobrados: Math.max(ativos, MIN_SEATS_AGENCY) };
}
