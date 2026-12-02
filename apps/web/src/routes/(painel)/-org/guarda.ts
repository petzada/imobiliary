/* eslint-disable @typescript-eslint/only-throw-error -- `throw redirect()` é a API do roteador */
// Guarda das telas do painel. Fecha por padrão: toda rota nova de `(painel)` exige sessão e
// organização, a menos que entre numa das listas abaixo. A segurança é das server functions;
// aqui é só levar a pessoa à tela certa.
import { redirect } from '@tanstack/react-router';

import { DESTINOS } from '../../../server/auth/regras';
import type { ContextoDoPainel } from '../../../server/org/contas';
import { buscarPainel } from '../../../server/org/funcoes';

/** Telas de entrada: sem sessão. */
const PUBLICAS = new Set([
  '/entrar',
  '/cadastro',
  '/verificar-email',
  '/recuperar-senha',
  '/nova-senha',
]);
/** Abrem com ou sem sessão e conferem a própria: o link de entrada e o do convite (E12-01). */
const PREFIXOS_PUBLICOS = ['/entrar/', '/convite/'];
/** Exigem sessão, mas não organização. */
const SEM_ORGANIZACAO = new Set<string>([DESTINOS.novaOrganizacao]);

export async function guardarPainel({
  pathname,
  href,
}: {
  pathname: string;
  href: string;
}): Promise<{ painel: ContextoDoPainel | undefined }> {
  const caminho = pathname.replace(/\/+$/, '');
  if (PUBLICAS.has(caminho) || PREFIXOS_PUBLICOS.some((p) => caminho.startsWith(p))) {
    return { painel: undefined };
  }

  const painel = await buscarPainel({ data: { caminho: href } });
  if (!painel) throw redirect({ to: '/entrar', search: { redirecionar: href } });
  if (painel.sessao.adminPlataforma && !painel.sessao.doisFatores) {
    throw redirect({ to: '/entrar/duas-etapas' });
  }
  if (!painel.atual && !SEM_ORGANIZACAO.has(caminho)) {
    throw redirect({ to: '/cadastro/organizacao', search: { redirecionar: href } });
  }
  return { painel };
}
