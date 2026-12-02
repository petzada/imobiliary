// Papéis do MVP (PRD §2). `assistente` é V2: o vínculo existe no banco, mas não abre o painel.
// Sem imports de servidor: as telas também usam.
import type { MemberRole } from '@imobiliary/shared/contracts';

export const PAPEIS_ATIVOS = ['owner', 'admin', 'corretor'] as const satisfies MemberRole[];
export type Papel = (typeof PAPEIS_ATIVOS)[number];

export const ehPapelAtivo = (papel: string): papel is Papel =>
  (PAPEIS_ATIVOS as readonly string[]).includes(papel);

/** Acesso `gestor` dos contratos: dono da conta autônoma ou admin da imobiliária. */
export const ehGestor = (papel: Papel): boolean => papel === 'owner' || papel === 'admin';
