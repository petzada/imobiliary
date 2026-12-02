/* eslint-disable @typescript-eslint/only-throw-error -- `throw redirect()` é a API do roteador */
// Guarda das telas do admin (E16). As `admin.*` conferem de novo com `fnDaPlataforma`
// (`server/org`). Para quem não é admin, a área não existe.
import { notFound, redirect } from '@tanstack/react-router';

import { DESTINOS } from '../../../server/auth/regras';
import { buscarAcessoAdmin } from '../../../server/org/funcoes';

export async function guardarAdmin({ href }: { href: string }) {
  const acesso = await buscarAcessoAdmin();
  if (acesso === 'entrar') throw redirect({ to: '/entrar', search: { redirecionar: href } });
  if (acesso === 'duas_etapas') throw redirect({ href: DESTINOS.duasEtapas });
  if (acesso === 'negado') throw notFound();
}
