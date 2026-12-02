/* eslint-disable @typescript-eslint/only-throw-error -- `throw notFound()` é a API do roteador */
// Dados da vitrine para o `loader` do layout. Arquivo à parte, importado sob demanda: o que fica
// na definição da rota vai para o pacote principal, que o painel e o site também baixam.
import type { ListingCard } from '@imobiliary/shared/contracts';
import { notFound, rootRouteId } from '@tanstack/react-router';
import { isApiFailure } from '../../api-error';
import { vitrineHeader, vitrineListings } from '../../server/vitrine/functions';

/** O imóvel de `/{slug}-{codigo}` na carteira; endereço que a vitrine não mostra dá 404. */
export function conferirImovel(caminho: string, imoveis: ListingCard[] = []): ListingCard {
  const imovel = imoveis.find((item) => item.codigo === caminho.split('-').at(-1));
  if (!imovel) throw notFound({ routeId: rootRouteId });
  return imovel;
}

export async function carregarVitrine() {
  try {
    const [cabecalho, carteira] = await Promise.all([
      vitrineHeader(),
      vitrineListings({ data: { filtros: '' } }),
    ]);
    return { cabecalho, imoveis: carteira.features.map((feature) => feature.properties) };
  } catch (error) {
    // Domínio sem vitrine: a página 404 do produto, não a tela de erro.
    if (isApiFailure(error) && error.body.code === 'nao_encontrado')
      throw notFound({ routeId: rootRouteId });
    throw error;
  }
}
