// Escolhe o passo. Endereço e CRECI são da conta: só dono e admin passam por eles.
import { getRouteApi } from '@tanstack/react-router';

import type { EstadoDoOnboarding } from '../../../../server/org/onboarding';
import type { Passo } from '../-textos';
import { Creci } from './Creci';
import { Dados } from './Dados';
import { Endereco } from './Endereco';
import { Imoveis } from './Imoveis';
import { Situacao } from './Situacao';

const Route = getRouteApi('/(painel)/onboarding/');

export interface PropsDoPasso {
  estado: EstadoDoOnboarding;
  /** Posição na sequência, quando o passo faz parte dela. */
  progresso: { atual: number; total: number };
  anterior: Passo | undefined;
  /** Para onde ir depois de gravar. Quem já concluiu volta à situação. */
  seguinte: string;
}

const endereco = (passo: Passo) => `/onboarding?passo=${passo}`;

export function Onboarding() {
  const estado = Route.useLoaderData();
  const { passo: pedido } = Route.useSearch();
  const passos: Passo[] = estado.gestor
    ? ['dados', 'creci', 'endereco', 'imoveis']
    : ['dados', 'imoveis'];

  const daVez = (): Passo => {
    if (!estado.dadosCompletos) return 'dados';
    if (pedido && (pedido === 'situacao' || passos.includes(pedido))) return pedido;
    if (estado.concluido || estado.situacao.estado !== 'em_validacao') return 'situacao';
    return passos[1]!;
  };
  const passo = daVez();
  if (passo === 'situacao') return <Situacao estado={estado} />;

  const posicao = passos.indexOf(passo);
  const props: PropsDoPasso = {
    estado,
    progresso: { atual: posicao + 1, total: passos.length },
    anterior: passos[posicao - 1],
    seguinte: endereco(estado.concluido ? 'situacao' : (passos[posicao + 1] ?? 'situacao')),
  };
  const Tela = { dados: Dados, creci: Creci, endereco: Endereco, imoveis: Imoveis }[passo];
  // A chave troca o formulário junto com o passo.
  return <Tela key={passo} {...props} />;
}
