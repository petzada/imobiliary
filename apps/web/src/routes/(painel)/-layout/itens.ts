// Itens da navegação do painel. Os quatro primeiros ficam na barra inferior do celular; os
// outros, em "Mais". Tela ainda não feita abre a página provisória do épico dono.
import type { IconName } from '@imobiliary/ui';

import type { OrganizacaoDoUsuario } from '../../../server/org/vinculos';
import { textosPainel as t } from './textos';

export const PRINCIPAIS = [
  { to: '/painel', rotulo: t.inicio, icone: 'home' },
  { to: '/imoveis', rotulo: t.imoveis, icone: 'building' },
  { to: '/leads', rotulo: t.leads, icone: 'message' },
  { to: '/visitas', rotulo: t.visitas, icone: 'calendar' },
] as const satisfies readonly { to: string; rotulo: string; icone: IconName }[];

const OUTROS = [
  { to: '/equipe', rotulo: t.equipe },
  { to: '/importar', rotulo: t.importar },
  { to: '/dominio', rotulo: t.dominio },
  { to: '/plano', rotulo: t.plano },
  { to: '/perfil', rotulo: t.perfil },
  { to: '/ajuda', rotulo: t.ajuda },
] as const;

/** Equipe só existe na imobiliária (T16). O que cada papel pode fazer é da tela de destino. */
export const outrosItens = (org: Pick<OrganizacaoDoUsuario, 'tipo'>) =>
  OUTROS.filter((item) => item.to !== '/equipe' || org.tipo === 'imobiliaria');

/** Fluxos de tela cheia, sem navegação: criar organização e onboarding (T8). */
const SEM_MOLDURA = new Set(['/cadastro/organizacao', '/onboarding']);
export const temMoldura = (pathname: string) => !SEM_MOLDURA.has(pathname.replace(/\/+$/, ''));
