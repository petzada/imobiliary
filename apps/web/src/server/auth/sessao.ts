// Guardas de sessão para as server functions (PRD §10.5.2, §19.6 item 8). `userId` vem sempre
// daqui, nunca da entrada. Organização e papel: `server/org`.
import { ApiException } from '@imobiliary/shared/contracts';

import type { Auth } from './auth';

export interface Sessao {
  userId: string;
  nome: string;
  email: string;
  adminPlataforma: boolean;
  doisFatores: boolean;
  /** Organização selecionada. O vínculo ainda precisa ser conferido (`server/org`). */
  organizacaoId: string | null;
}

export async function lerSessao(auth: Auth, headers: Headers): Promise<Sessao | null> {
  const dados = await auth.api.getSession({ headers });
  if (!dados) return null;
  const { user, session } = dados;
  return {
    userId: user.id,
    nome: user.name,
    email: user.email,
    adminPlataforma: user.adminPlataforma === true,
    doisFatores: user.twoFactorEnabled === true,
    organizacaoId: session.activeOrganizationId ?? null,
  };
}

/** Acesso `usuario`. Admin da plataforma sem 2FA não usa nada até ativar (RNF-23). */
export async function exigirSessao(auth: Auth, headers: Headers): Promise<Sessao> {
  const sessao = await lerSessao(auth, headers);
  if (!sessao) throw new ApiException('nao_autenticado');
  if (sessao.adminPlataforma && !sessao.doisFatores) {
    throw new ApiException('sem_permissao', 'Ative a verificação em duas etapas');
  }
  return sessao;
}

/** Acesso `plataforma` (E16). */
export async function exigirAdminPlataforma(auth: Auth, headers: Headers): Promise<Sessao> {
  const sessao = await exigirSessao(auth, headers);
  if (!sessao.adminPlataforma) throw new ApiException('sem_permissao');
  return sessao;
}
