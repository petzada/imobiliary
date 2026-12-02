/* eslint-disable @typescript-eslint/only-throw-error -- `throw notFound()` é a API do roteador */
// Dados da vitrine para o `loader` do layout. Arquivo à parte, importado sob demanda: o que fica
// na definição da rota vai para o pacote principal, que o painel e o site também baixam.
import { notFound, rootRouteId } from '@tanstack/react-router';
import { isApiFailure } from '../../api-error';
import { vitrineHeader, vitrineListings } from '../../server/vitrine/functions';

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
