// Regras para publicar um imóvel (RF-42). O que bloqueia é erro; o resto é aviso.
import {
  DESCRIPTION_MAX,
  hasHouseNumber,
  type ListingDataFields,
  type ListingLocationFields,
  mainArea,
  MIN_PHOTOS_FOR_PORTALS,
  TITLE_MAX,
  TITLE_MIN,
} from './listing';
import { BrazilPoint, CodigoIbge } from './primitives';

export type PublishIssue = {
  campo: keyof ListingDataFields | keyof ListingLocationFields | 'fotos';
  mensagem: string;
};
export type PublishCheck = { ok: boolean; erros: PublishIssue[]; avisos: PublishIssue[] };

/** Devolve todos os problemas de uma vez, para a tela de revisão e para o servidor. */
export function checkPublish(
  listing: ListingDataFields & ListingLocationFields,
  readyPhotos: number,
): PublishCheck {
  const erros: PublishIssue[] = [];
  const check = (failed: boolean, campo: PublishIssue['campo'], mensagem: string) => {
    if (failed) erros.push({ campo, mensagem });
  };
  const blank = (value: string | null) => !value?.trim();
  const title = listing.titulo?.trim().length ?? 0;
  const { andar, pavimentos, suites, quartos, preco } = listing;

  check(!listing.finalidade, 'finalidade', 'Escolha venda ou locação');
  check(!listing.tipo, 'tipo', 'Escolha o tipo');
  check(title < TITLE_MIN, 'titulo', `O título precisa de pelo menos ${TITLE_MIN} caracteres`);
  check(title > TITLE_MAX, 'titulo', `O título aceita até ${TITLE_MAX} caracteres`);
  check(
    (listing.descricao?.trim().length ?? 0) > DESCRIPTION_MAX,
    'descricao',
    `A descrição aceita até ${DESCRIPTION_MAX} caracteres`,
  );
  check(preco === null || preco <= 0, 'preco', 'Informe um preço maior que zero');
  check(!((mainArea(listing) ?? 0) > 0), 'areaUtil', 'Informe uma área maior que zero');
  check((suites ?? 0) > (quartos ?? 0), 'suites', 'Há mais suítes que quartos');
  check(
    andar !== null && pavimentos !== null && andar > pavimentos,
    'andar',
    'O andar é maior que o número de pavimentos',
  );
  check(blank(listing.rua), 'rua', 'Informe a rua');
  check(hasHouseNumber(listing.rua ?? ''), 'rua', 'Deixe o número só no campo Número');
  check(blank(listing.bairro), 'bairro', 'Informe o bairro');
  check(blank(listing.cidade), 'cidade', 'Informe a cidade');
  check(!CodigoIbge.safeParse(listing.codigoIbge).success, 'codigoIbge', 'Confirme a cidade');
  check(!BrazilPoint.safeParse(listing.geom).success, 'geom', 'Marque o imóvel no mapa, no Brasil');

  const avisos: PublishIssue[] =
    readyPhotos < MIN_PHOTOS_FOR_PORTALS
      ? [{ campo: 'fotos', mensagem: `Os portais exigem ${MIN_PHOTOS_FOR_PORTALS} fotos ou mais` }]
      : [];
  return { ok: erros.length === 0, erros, avisos };
}
