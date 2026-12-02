// Lê o conjunto fixo de avaliação (E14-04): `conjunto/imoveis.jsonl`, um imóvel por linha, e
// `conjunto/fotos.json`, o gabarito das fotos de exemplo. Tudo fictício; as fotos são as de
// demonstração do protótipo (Unsplash) e os defeitos fabricados a partir delas.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CasoDeAvaliacao,
  type ClienteDeIa,
  FotoDeExemplo,
  type FotoEsperada,
} from '@imobiliary/shared/ai';
import {
  AiPhotosResult,
  MIN_PHOTOS_FOR_PORTALS,
  type RoomType,
} from '@imobiliary/shared/contracts';

export const RAIZ = join(import.meta.dirname, '../..');
const PASTA = join(import.meta.dirname, 'conjunto');

export function carregarConjunto(pasta = PASTA) {
  const casos = readFileSync(join(pasta, 'imoveis.jsonl'), 'utf8')
    .split('\n')
    .filter((linha) => linha.trim())
    .map((linha) => CasoDeAvaliacao.parse(JSON.parse(linha)));
  const manifesto = JSON.parse(readFileSync(join(pasta, 'fotos.json'), 'utf8')) as object;
  const fotos = new Map(
    Object.entries(manifesto).map(([chave, foto]) => [chave, FotoDeExemplo.parse(foto)]),
  );
  return { casos, fotos };
}
export type Conjunto = ReturnType<typeof carregarConjunto>;

/** Gabarito das fotos de um imóvel; a segunda cópia de um arquivo é a duplicada. */
export function fotosEsperadas(caso: CasoDeAvaliacao, { fotos }: Conjunto): FotoEsperada[] {
  return caso.fotos.map((chave, i) => {
    const foto = fotos.get(chave);
    if (!foto) throw new Error(`${caso.id}: foto desconhecida ${chave}`);
    const repetida = caso.fotos.indexOf(chave) < i;
    return {
      photoId: `${caso.id}-${i + 1}`,
      comodo: foto.comodo,
      aceitos: foto.aceitos,
      flags: repetida ? [...foto.flags, 'duplicada' as const] : foto.flags,
    };
  });
}

/** A resposta certa para as fotos de um imóvel, no formato do contrato. */
export function fotosDeReferencia(esperadas: readonly FotoEsperada[]): AiPhotosResult {
  const peso = (comodo: RoomType) => (comodo === 'fachada' ? 0 : comodo === 'sala' ? 1 : 2);
  const ordem = esperadas
    .toSorted((a, b) => a.flags.length - b.flags.length || peso(a.comodo) - peso(b.comodo))
    .map((foto) => foto.photoId);
  return AiPhotosResult.parse({
    fotos: esperadas.map(({ photoId, comodo, flags }) => ({
      photoId,
      comodo,
      qualidadeFlags: flags,
    })),
    ordemSugerida: ordem,
    capaSugerida: ordem[0] ?? null,
    faltamFotos: Math.max(0, MIN_PHOTOS_FOR_PORTALS - esperadas.length),
  });
}

/** IA gravada do conjunto: devolve a resposta de referência do imóvel, sem rede nem custo. */
export const clienteDeReferencia = (caso: CasoDeAvaliacao): ClienteDeIa => ({
  gerar: (pedido) =>
    Promise.resolve({
      texto: JSON.stringify(caso.esperado),
      parada: 'fim',
      usos: [{ modelo: pedido.modelo, entrada: 0, saida: 0 }],
    }),
});
