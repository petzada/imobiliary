/** Contas dos gestos de BottomSheet e Lightbox, separadas para teste. */

export const SHEET_SNAPS = { peek: 0.25, half: 0.6, full: 0.95 } as const;
export type SheetSnap = keyof typeof SHEET_SNAPS;
export const SHEET_ORDER: SheetSnap[] = ['peek', 'half', 'full'];

/** Quanto o painel ainda desliza depois de solto, em ms de velocidade (inércia). */
const INERTIA_MS = 180;
/** Acima disso (px/ms) o gesto é um arremesso e muda pelo menos uma altura. */
const FLICK = 0.5;

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** Altura vizinha, sem passar das pontas. */
export function stepSnap(from: SheetSnap, direction: 1 | -1): SheetSnap {
  return SHEET_ORDER[clamp(SHEET_ORDER.indexOf(from) + direction, 0, SHEET_ORDER.length - 1)]!;
}

/**
 * Altura em que o painel para ao ser solto.
 * `visible`: px visíveis agora; `velocity`: px/ms, positivo para baixo.
 */
export function resolveSheetSnap(
  visible: number,
  velocity: number,
  viewport: number,
  from: SheetSnap,
): SheetSnap {
  const projected = (visible - velocity * INERTIA_MS) / viewport;
  const nearest = SHEET_ORDER.reduce((best, snap) =>
    Math.abs(SHEET_SNAPS[snap] - projected) < Math.abs(SHEET_SNAPS[best] - projected) ? snap : best,
  );
  if (Math.abs(velocity) > FLICK && nearest === from) return stepSnap(from, velocity < 0 ? 1 : -1);
  return nearest;
}

/** Deslize horizontal na galeria: -1 volta, 1 avança, 0 fica. */
export function resolveSwipe(dx: number, velocity: number, width: number): -1 | 0 | 1 {
  if (Math.abs(dx) < 8) return 0;
  if (Math.abs(dx) > width * 0.2 || Math.abs(velocity) > FLICK) return dx < 0 ? 1 : -1;
  return 0;
}

/** Guarda as últimas amostras de um ponteiro e devolve a velocidade recente em px/ms. */
export function createVelocityTracker() {
  let samples: { position: number; time: number }[] = [];
  return {
    add(position: number, time: number) {
      samples = [...samples.filter((sample) => time - sample.time < 100), { position, time }];
    },
    get(): number {
      const first = samples[0];
      const last = samples.at(-1);
      if (!first || !last || last.time === first.time) return 0;
      return (last.position - first.position) / (last.time - first.time);
    },
  };
}
