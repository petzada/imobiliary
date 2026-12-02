// Números em pt-BR (RNF-71). `NBSP` mantém valor e unidade na mesma linha.
import type { Purpose } from '../contracts/listing';

const NBSP = ' ';
export const STRAIGHT_LINE_LABEL = 'linha reta';

export const formatNumber = (value: number, maxDecimals = 0, minDecimals = 0): string =>
  new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits: maxDecimals,
    minimumFractionDigits: minDecimals,
  }).format(value);

/** `R$ 1.480.000`; centavos só quando existem: `R$ 83,33`. */
export function formatBRL(value: number): string {
  const cents = Math.round(value * 100) % 100 === 0 ? 0 : 2;
  return `R$${NBSP}${formatNumber(value, cents, cents)}`;
}

const perMonth = (purpose: Purpose) => (purpose === 'locacao' ? '/mês' : '');

export const formatPrice = (price: number, purpose: Purpose): string =>
  formatBRL(price) + perMonth(purpose);

/** Preço curto para pins: `R$ 465 mil`, `R$ 1,48 mi`, `R$ 2.300/mês`. */
export function formatPriceShort(price: number, purpose: Purpose): string {
  if (purpose === 'locacao' || price < 1000) return formatPrice(price, purpose);
  // A partir de 999.500 o arredondamento daria "1.000 mil".
  if (price >= 999_500) return `R$${NBSP}${formatNumber(price / 1e6, 2)}${NBSP}mi`;
  return `R$${NBSP}${formatNumber(price / 1000)}${NBSP}mil`;
}

export const formatArea = (squareMeters: number): string =>
  `${formatNumber(squareMeters, 2)}${NBSP}m²`;

export const formatPricePerSquareMeter = (price: number, area: number, purpose: Purpose): string =>
  `${formatBRL(Math.round(price / area))}/m²${perMonth(purpose)}`;

/** IPTU é guardado por ano; o mensal é só equivalência (PRD §3, item 6). */
export const monthlyIptu = (annual: number): number => Math.round((annual / 12) * 100) / 100;

export const formatIptu = (annual: number): { anual: string; mensal: string } => ({
  anual: `${formatBRL(annual)}/ano`,
  mensal: `${formatBRL(monthlyIptu(annual))}/mês`,
});

/** `420 m` (de 10 em 10), `1,2 km`; múltiplos de 250 m saem exatos: `1,25 km`. */
export function formatDistance(meters: number): string {
  const exact = meters % 250 === 0;
  const rounded = exact ? meters : Math.round(meters / 10) * 10;
  if (rounded < 1000) return `${formatNumber(rounded)}${NBSP}m`;
  return `${formatNumber(rounded / 1000, exact ? 2 : 1)}${NBSP}km`;
}

/** Distância do entorno sempre com o aviso obrigatório (RF-31). */
export const formatNearbyDistance = (meters: number): string =>
  `${formatDistance(meters)} ${STRAIGHT_LINE_LABEL}`;

export const formatWalkingTime = (minutes: number): string => `${minutes}${NBSP}min a pé`;
