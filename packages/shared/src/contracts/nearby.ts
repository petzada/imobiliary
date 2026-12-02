// Entorno (RF-31): distâncias em linha reta, grosseiras quando o ponto exato é privado.
import { z } from 'zod';

import type { LocationLevel } from './listing';
import { text } from './primitives';

export const NearbyCategory = z.enum([
  'estacao',
  'escola',
  'saude',
  'mercado',
  'parque',
  'shopping',
]);
export type NearbyCategory = z.infer<typeof NearbyCategory>;

export const NEARBY_ROUNDING_M = 250;
export const NEARBY_MAX_BY_LEVEL: Record<LocationLevel, number> = {
  exata: 6,
  rua: 3,
  aproximada: 3,
};

/** Tempo a pé estimado: 30% a mais que a linha reta, a 80 m por minuto. */
export const walkingMinutes = (distanceM: number): number =>
  Math.max(1, Math.round((distanceM * 1.3) / 80));

export const Nearby = z.strictObject({
  categoria: NearbyCategory,
  nome: text(160),
  distanciaM: z.int().min(0),
  minutosAPe: z.int().min(1),
});
export type Nearby = z.infer<typeof Nearby>;

/**
 * Resposta pública do entorno para um nível. Fora do nível exato, exige múltiplos de 250 m,
 * tempo calculado sobre o valor arredondado e no máximo 3 categorias.
 */
export const nearbyListFor = (level: LocationLevel) =>
  z
    .array(Nearby)
    .max(NEARBY_MAX_BY_LEVEL[level])
    .superRefine((list, ctx) => {
      if (new Set(list.map((item) => item.categoria)).size !== list.length) {
        ctx.addIssue({ code: 'custom', message: 'Categoria repetida' });
      }
      if (level === 'exata') return;
      list.forEach((item, index) => {
        if (
          item.distanciaM % NEARBY_ROUNDING_M !== 0 ||
          item.minutosAPe !== walkingMinutes(item.distanciaM)
        ) {
          ctx.addIssue({ code: 'custom', path: [index], message: 'Distância não arredondada' });
        }
      });
    });
