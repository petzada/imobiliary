// Preços e assentos (D9, D17, §17): sem taxa de implantação, multa nem extra.
import {
  PLAN_PRICE_BRL,
  type BillingCycle,
  type OrgType,
  type Plan,
} from '@imobiliary/shared/contracts';

/** No anual, dois meses saem de graça. */
export const MESES_COBRADOS_NO_ANUAL = 10;
export const ASSENTOS_MINIMOS = 2;

export const planoDe = (tipo: OrgType): Plan =>
  tipo === 'imobiliaria' ? 'imobiliaria' : 'corretor';

/** Na imobiliária, um assento por corretor ativo (§11.1), com mínimo de 2. */
export const assentosCobrados = (plano: Plan, corretoresAtivos: number): number =>
  plano === 'corretor' ? 1 : Math.max(ASSENTOS_MINIMOS, corretoresAtivos);

/** Valor de cada cobrança do ciclo. */
export const valorDoCiclo = (plano: Plan, assentos: number, ciclo: BillingCycle): number =>
  PLAN_PRICE_BRL[plano] * assentos * (ciclo === 'anual' ? MESES_COBRADOS_NO_ANUAL : 1);
