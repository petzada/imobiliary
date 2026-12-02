// O que cada perfil muda no mapa (PRD §9.4, §9.6, D8). A escolha automática completa
// (memória, tela, tempo do primeiro quadro) é do E05-08.
import type { QualityProfile } from '@imobiliary/shared/contracts';

export interface QualitySettings {
  maxPitch: number;
  pixelRatio: number;
  antialias: boolean;
  buildingMinZoom: number;
  /** `null` = sem relevo. */
  terrainExaggeration: number | null;
  /** `menos` (celular, §9.6): ruas secundárias, bairros e o entorno miúdo só de perto. */
  labels: 'todos' | 'menos';
  /** Sombreado do relevo e traços miúdos (trilhas, dormentes): só nos perfis completos. */
  relief: boolean;
}

/** Por capacidade de entrada, nunca por user-agent. */
export const defaultQuality = (): QualityProfile =>
  matchMedia('(pointer: coarse)').matches ? 'leve' : 'alto';

export function qualitySettings(profile: QualityProfile, devicePixelRatio = 1): QualitySettings {
  const full = profile === 'alto' || profile === 'medio';
  return {
    maxPitch: full ? 75 : 60,
    pixelRatio: full ? devicePixelRatio : Math.min(devicePixelRatio, 2),
    antialias: full,
    buildingMinZoom: full ? 14 : 15,
    terrainExaggeration: profile === '2d' ? null : full ? 1.4 : 1.2,
    labels: full ? 'todos' : 'menos',
    relief: full,
  };
}
