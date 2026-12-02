// Avaliação das fotos inteligentes (RF-76, E14-03) contra o gabarito do conjunto.
import {
  type AiPhotosResult,
  MIN_PHOTOS_FOR_PORTALS,
  type PhotoQualityFlag,
  type RoomType,
} from '../../contracts';

export const META_DE_ACERTO_DE_COMODO = 0.85;

export interface FotoEsperada {
  photoId: string;
  comodo: RoomType;
  /** Outras respostas certas para foto ambígua (sala com cozinha aberta, por exemplo). */
  aceitos?: readonly RoomType[];
  flags: readonly PhotoQualityFlag[];
}

export interface AvaliacaoDeFotos {
  fotos: number;
  comodosCertos: number;
  flagsEsperadas: number;
  flagsAchadas: number;
  flagsAMais: number;
  /** Ordem, capa e aviso de poucas fotos. */
  problemas: string[];
}

const NA_FRENTE: readonly RoomType[] = ['fachada', 'sala'];

export function avaliarFotos(
  saida: AiPhotosResult,
  esperadas: readonly FotoEsperada[],
): AvaliacaoDeFotos {
  const porId = new Map(saida.fotos.map((foto) => [foto.photoId, foto]));
  const avaliacao: AvaliacaoDeFotos = {
    fotos: esperadas.length,
    comodosCertos: 0,
    flagsEsperadas: 0,
    flagsAchadas: 0,
    flagsAMais: 0,
    problemas: [],
  };
  for (const esperada of esperadas) {
    const foto = porId.get(esperada.photoId);
    avaliacao.flagsEsperadas += esperada.flags.length;
    if (!foto) {
      avaliacao.problemas.push(`${esperada.photoId} ficou sem classificação`);
      continue;
    }
    if ([esperada.comodo, ...(esperada.aceitos ?? [])].includes(foto.comodo)) {
      avaliacao.comodosCertos += 1;
    }
    for (const flag of foto.qualidadeFlags) {
      if (esperada.flags.includes(flag)) avaliacao.flagsAchadas += 1;
      else avaliacao.flagsAMais += 1;
    }
  }

  const ids = esperadas.map((foto) => foto.photoId);
  const ordem = saida.ordemSugerida;
  if (ordem.length !== ids.length || !ids.every((id) => ordem.includes(id))) {
    avaliacao.problemas.push('a ordem sugerida não tem cada foto uma vez');
  }
  const daFrente = esperadas.filter((f) => NA_FRENTE.includes(f.comodo) && f.flags.length === 0);
  if (daFrente.length > 0) {
    const servem = new Set(daFrente.map((f) => f.photoId));
    if (!servem.has(ordem[0] ?? ''))
      avaliacao.problemas.push('a ordem não começa por fachada ou sala');
    if (!servem.has(saida.capaSugerida ?? ''))
      avaliacao.problemas.push('a capa não é fachada ou sala');
  }
  const faltam = Math.max(0, MIN_PHOTOS_FOR_PORTALS - esperadas.length);
  if (saida.faltamFotos !== faltam) avaliacao.problemas.push(`deveria avisar que faltam ${faltam}`);
  return avaliacao;
}
